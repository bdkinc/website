import { timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const maxBodyBytes = 16 * 1024;

export function truncateMessage(message) {
  // WordPress checks strlen() on decoded JSON. Stop before splitting a code point.
  let bytes = 0;
  let result = '';
  for (const char of message) {
    bytes += Buffer.byteLength(char);
    if (bytes > 500) break;
    result += char;
  }
  return result;
}

function milliseconds(value, fallback, minimum = 1) {
  const ms = Number(value ?? fallback);
  if (!Number.isInteger(ms) || ms < minimum || ms > 2_147_483_647) {
    throw new Error('Invalid relay health timing configuration');
  }
  return ms;
}

function isHttpUrl(value) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
}

function send(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function bodyTooLarge(req) {
  if (Number(req.headers['content-length']) > maxBodyBytes) return true;
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) return true;
  }
  return false;
}

export function createDeployRelay(config, {
  fetch = globalThis.fetch,
  now = () => performance.now(),
  sleep = delay,
} = {}) {
  const token = config.BDK_DEPLOY_HOOK_TOKEN?.trim();
  const secret = config.BDK_DEPLOY_CALLBACK_SECRET?.trim();
  const deployUrls = (config.DOKPLOY_DEPLOY_URL ?? '').split(',').map(url => url.trim()).filter(Boolean);
  const healthUrl = config.SITE_HEALTH_URL;
  const callbackUrl = config.WORDPRESS_URL?.replace(/\/+$/, '') + '/wp-json/bdk/v1/deployment-status';
  const configured = Boolean(token && secret && deployUrls.length > 0 && [callbackUrl, healthUrl, ...deployUrls].every(isHttpUrl));
  const interval = milliseconds(config.HEALTH_POLL_INTERVAL_MS, 5000);
  const timeout = milliseconds(config.HEALTH_TIMEOUT_MS, 600000);
  const minWait = milliseconds(config.HEALTH_MIN_WAIT_MS, 15000, 0);
  let activeDeploymentId = null;
  let queuedDeploymentId = null;
  let running = Promise.resolve();

  async function request(label, url, options) {
    // Never forward credentials on redirects or include secret hook URLs in failures.
    let response;
    try {
      response = await fetch(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    } catch {
      throw new Error(`${label} request failed or timed out`);
    }
    await response.body?.cancel();
    return response;
  }

  async function report(deploymentId, state, message) {
    const response = await request('WordPress callback', callbackUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ deploymentId, state, message: truncateMessage(message) }),
    });
    if (!response.ok && response.status !== 409) {
      throw new Error(`WordPress callback returned HTTP ${response.status}`);
    }
  }

  async function sampleHealth(limit) {
    try {
      const response = await fetch(healthUrl, {
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(Math.ceil(limit)),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      return await response.json();
    } catch {
      // Temporary unavailability and non-JSON proxy responses are expected during rollout.
      return null;
    }
  }

  async function waitForLive(baseline) {
    const start = now();
    const deadline = start + timeout;
    while (now() < deadline) {
      await sleep(Math.min(interval, deadline - now()));
      const remaining = deadline - now();
      if (remaining <= 0) break;
      const health = await sampleHealth(Math.min(10000, remaining));
      if (now() >= deadline) break;
      if (health?.ok !== true) continue;
      if (baseline) {
        if (typeof health.startedAt === 'string' && health.startedAt && health.startedAt !== baseline) return;
      } else if (now() - start >= minWait) {
        return;
      }
    }
    throw new Error('Timed out waiting for the new site to serve traffic');
  }

  async function deploy(deploymentId) {
    try {
      const baseline = await sampleHealth(Math.min(10000, timeout));
      await report(deploymentId, 'building', 'Triggered Dokploy rebuild');
      const method = (config.DOKPLOY_DEPLOY_METHOD || 'POST').toUpperCase();
      const branch = (config.DOKPLOY_DEPLOY_BRANCH || 'main').trim() || 'main';
      const headers = {};
      if (config.DOKPLOY_DEPLOY_TOKEN) headers.Authorization = `Bearer ${config.DOKPLOY_DEPLOY_TOKEN}`;
      let body;
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json';
        headers['x-github-event'] = 'push';
        body = JSON.stringify({ ref: `refs/heads/${branch}` });
      }
      for (const [index, url] of deployUrls.entries()) {
        const label = `Dokploy hook ${index + 1}`;
        const response = await request(label, url, { method, headers, ...(body ? { body } : {}) });
        if (!response.ok) throw new Error(`${label} returned HTTP ${response.status}`);
      }
      await waitForLive(baseline?.startedAt);
      await report(deploymentId, 'live', 'Site health check passed');
    } catch (error) {
      console.error('Deployment', deploymentId, 'failed:', error.message);
      try {
        await report(deploymentId, 'failed', error.message);
      } catch (callbackError) {
        console.error('Deployment', deploymentId, 'callback error:', callbackError.message);
      }
    }
  }

  async function drain() {
    while (activeDeploymentId) {
      await deploy(activeDeploymentId);
      activeDeploymentId = queuedDeploymentId;
      queuedDeploymentId = null;
    }
  }

  async function handle(req, res) {
    if (req.url === '/health' && req.method === 'GET') {
      return send(res, 200, {
        ok: true, service: 'bdk-deploy-relay', activeDeploymentId, queuedDeploymentId,
      });
    }
    if (req.url !== '/webhook' && req.url !== '/health') return send(res, 404, { error: 'Not found' });
    if (req.method !== 'POST' || req.url !== '/webhook') {
      res.setHeader('Allow', req.url === '/health' ? 'GET' : 'POST');
      return send(res, 405, { error: 'Method not allowed' });
    }
    if (!configured) return send(res, 500, { error: 'Relay configuration incomplete' });
    const actual = Buffer.from(req.headers.authorization ?? '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return send(res, 401, { error: 'Unauthorized' });
    }
    const deploymentId = req.headers['x-bdk-deployment-id'];
    if (!/^[a-f0-9-]{36}$/.test(deploymentId)) return send(res, 400, { error: 'Invalid deployment ID' });
    try {
      if (await bodyTooLarge(req)) {
        res.setHeader('Connection', 'close');
        return send(res, 413, { error: 'Body too large' });
      }
    } catch {
      return send(res, 400, { error: 'Incomplete request' });
    }

    const queued = activeDeploymentId !== null;
    send(res, 202, { accepted: true, deploymentId, queued });
    // A retry of the active ID must not evict a newer pending deployment.
    if (queued) {
      if (deploymentId !== activeDeploymentId) queuedDeploymentId = deploymentId;
    } else {
      activeDeploymentId = deploymentId;
      running = drain();
    }
  }

  return { handle, whenIdle: () => running };
}
