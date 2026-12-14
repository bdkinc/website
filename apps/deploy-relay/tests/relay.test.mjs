import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createDeployRelay, truncateMessage } from '../src/relay.mjs';

const config = {
  WORDPRESS_URL: 'https://cms.test/',
  BDK_DEPLOY_HOOK_TOKEN: 'hook',
  BDK_DEPLOY_CALLBACK_SECRET: 'callback',
  DOKPLOY_DEPLOY_URL: 'https://dokploy.test/rebuild',
  SITE_HEALTH_URL: 'https://site.test/api/health',
  HEALTH_POLL_INTERVAL_MS: 5,
  HEALTH_TIMEOUT_MS: 30,
  HEALTH_MIN_WAIT_MS: 15,
};
const callback = 'https://cms.test/wp-json/bdk/v1/deployment-status';
const old = { ok: true, startedAt: '2026-12-14T10:00:00.000Z' };
const fresh = { ok: true, startedAt: '2026-12-14T10:01:00.000Z' };

// Exercise real incoming HTTP. Only outbound calls and elapsed time are simulated.
async function fixture(t, { env, health = [old, fresh], trigger, wp } = {}) {
  const events = [];
  const reports = [];
  const hooks = [];
  let time = 0;
  let polls = 0;
  const relay = createDeployRelay({ ...config, ...env }, {
    now: () => time,
    sleep: async ms => { time += ms; },
    fetch: async (url, options) => {
      if (url === config.SITE_HEALTH_URL) {
        events.push('health');
        const sample = health[Math.min(polls++, health.length - 1)];
        if (sample instanceof Error) throw sample;
        return Response.json(sample);
      }
      if (url === callback) {
        const payload = JSON.parse(options.body);
        events.push(payload.state);
        reports.push({ ...payload, options, time });
        return wp ? wp(payload) : new Response();
      }
      events.push('trigger');
      hooks.push({ url, options });
      return trigger ? trigger() : new Response(null, { status: 202 });
    },
  });
  const server = createServer(relay.handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const post = (id = randomUUID(), authorization = 'Bearer hook', body = '{}') => fetch(origin + '/webhook', {
    method: 'POST',
    headers: {
      ...(authorization && { Authorization: authorization }),
      ...(id && { 'X-BDK-Deployment-ID': id }),
    },
    body, duplex: 'half', signal: AbortSignal.timeout(3000),
  });
  return {
    events, reports, hooks, post, origin, idle: relay.whenIdle,
    status: async () => (await fetch(origin + '/health')).json(),
  };
}

test('rejects missing and wrong tokens, invalid IDs and unsupported methods', async t => {
  const f = await fixture(t);
  for (const token of [null, 'Bearer nope', 'hook']) {
    assert.equal((await f.post(randomUUID(), token)).status, 401);
  }
  for (const id of [null, 'bad', 'A'.repeat(36)]) assert.equal((await f.post(id)).status, 400);
  const response = await fetch(f.origin + '/webhook');
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'POST');
  assert.deepEqual(f.events, []);
});

for (const key of ['BDK_DEPLOY_HOOK_TOKEN', 'BDK_DEPLOY_CALLBACK_SECRET', 'DOKPLOY_DEPLOY_URL']) {
  test(`fails closed without ${key}`, async t => {
    const f = await fixture(t, { env: { [key]: '' } });
    assert.equal((await f.post()).status, 500);
    assert.deepEqual(f.events, []);
  });
}

test('limits both declared and chunked body bytes to 16 KiB inclusive', async t => {
  const f = await fixture(t);
  const limit = Buffer.alloc(16384);
  async function* chunks() {
    yield limit;
    yield '!';
  }
  for (const body of [Buffer.alloc(16385), chunks()]) {
    assert.equal((await f.post(undefined, undefined, body)).status, 413);
  }
  assert.deepEqual(f.events, []);
  assert.equal((await f.post(undefined, undefined, limit)).status, 202);
  await f.idle();
});

test('accepts immediately and only reports live on a healthy replacement', async t => {
  const id = randomUUID();
  const f = await fixture(t, { health: [old, old, { ok: true }, { ...fresh, ok: false }, fresh] });
  const response = await f.post(id);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true, deploymentId: id, queued: false });
  await f.idle();
  assert.deepEqual(f.events, ['health', 'building', 'trigger', 'health', 'health', 'health', 'health', 'live']);
  assert.equal(f.reports[0].message, 'Triggered Dokploy rebuild');
  for (const report of f.reports) {
    assert.equal(report.deploymentId, id);
    assert.equal(report.options.method, 'POST');
    assert.equal(report.options.headers.Authorization, 'Bearer callback');
    assert.equal(report.options.headers['Content-Type'], 'application/json');
  }
  assert.equal(f.hooks[0].url, config.DOKPLOY_DEPLOY_URL);
  assert.equal(f.hooks[0].options.method, 'POST');
  assert.equal(f.hooks[0].options.headers.Authorization, undefined);
});

test('only runs first and latest when publishes overlap', async t => {
  const gate = Promise.withResolvers();
  t.after(() => gate.resolve());
  const f = await fixture(t, {
    health: [old, fresh, fresh, { ...fresh, startedAt: '2026-12-14T10:02:00.000Z' }],
    trigger: async () => { await gate.promise; return new Response(); },
  });
  const [first, second, latest] = [randomUUID(), randomUUID(), randomUUID()];
  assert.equal((await f.post(first)).status, 202);
  for (const id of [second, latest]) {
    assert.deepEqual(await (await f.post(id)).json(), { accepted: true, deploymentId: id, queued: true });
  }
  assert.deepEqual(await f.status(), {
    ok: true, service: 'bdk-deploy-relay', activeDeploymentId: first, queuedDeploymentId: latest,
  });
  assert.equal(f.hooks.length, 1);
  gate.resolve();
  await f.idle();
  assert.deepEqual(f.reports.map(r => [r.deploymentId, r.state]), [
    [first, 'building'], [first, 'live'], [latest, 'building'], [latest, 'live'],
  ]);
  assert.equal(f.hooks.length, 2);
  assert.deepEqual(await f.status(), {
    ok: true, service: 'bdk-deploy-relay', activeDeploymentId: null, queuedDeploymentId: null,
  });
});

test('triggers configured review hooks with the selected method and token', async t => {
  const urls = [config.DOKPLOY_DEPLOY_URL, 'https://review.test/rebuild'];
  const f = await fixture(t, { env: {
    DOKPLOY_DEPLOY_URL: urls.join(', '), DOKPLOY_DEPLOY_METHOD: 'GET', DOKPLOY_DEPLOY_TOKEN: 'deploy',
  } });
  await f.post();
  await f.idle();
  assert.deepEqual(f.hooks.map(h => h.url), urls);
  for (const hook of f.hooks) {
    assert.equal(hook.options.method, 'GET');
    assert.equal(hook.options.headers.Authorization, 'Bearer deploy');
    assert.equal(hook.options.redirect, 'manual');
  }
  assert.equal(f.reports.at(-1).state, 'live');
});

test('Dokploy HTTP errors and network failures report a concise failure without leaking secrets', async t => {
  for (const trigger of [
    () => new Response('private'.repeat(200), { status: 503 }),
    () => { throw new Error('private'); },
  ]) {
    const f = await fixture(t, { trigger });
    await f.post();
    await f.idle();
    assert.deepEqual(f.events, ['health', 'building', 'trigger', 'failed']);
    const message = f.reports.at(-1).message;
    assert.match(message, /Dokploy/);
    assert.doesNotMatch(message, /private/);
    assert.ok(Buffer.byteLength(message) <= 500);
  }
});

test('the old healthy container cannot pass even after the grace period', async t => {
  const f = await fixture(t, { health: [old] });
  await f.post();
  await f.idle();
  assert.deepEqual(f.reports.map(r => r.state), ['building', 'failed']);
  assert.match(f.reports.at(-1).message, /Timed out/);
  assert.equal(f.reports.at(-1).time, config.HEALTH_TIMEOUT_MS);
});

test('unreachable baseline requires grace period and healthy response', async t => {
  const f = await fixture(t, { health: [new Error('offline'), fresh, fresh, { ok: false }, fresh] });
  await f.post();
  await f.idle();
  assert.equal(f.reports.at(-1).state, 'live');
  assert.equal(f.reports.at(-1).time, 20);
});

test('stale WordPress callbacks do not fail a deployment', async t => {
  const f = await fixture(t, { wp: () => new Response(null, { status: 409 }) });
  await f.post();
  await f.idle();
  assert.deepEqual(f.events, ['health', 'building', 'trigger', 'health', 'live']);
});

test('truncates UTF-8 by complete code points within 500 bytes', () => {
  assert.equal(truncateMessage('é'.repeat(251)), 'é'.repeat(250));
  const prefix = '界'.repeat(165) + '🚀';
  assert.equal(Buffer.byteLength(prefix), 499);
  assert.equal(truncateMessage(prefix + '🚀'), prefix);
  assert.equal(truncateMessage(prefix + 'ab'), prefix + 'a');
});
