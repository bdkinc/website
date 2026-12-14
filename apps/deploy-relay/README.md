# BDK deploy relay

A single Node 24 process bridges WordPress publish events to Dokploy. It uses only Node built-ins. Run one replica per site and keep its HTTP port private.

## Local checks

From the repository root, run `node --test --test-isolation=none apps/deploy-relay/tests/relay.test.mjs` or `npm test -w @bdkinc/deploy-relay`. Tests use an ephemeral loopback server, simulated outbound requests and a virtual clock. They require no credentials and trigger no deployments.

For a local smoke test, copy `.env.example` to `apps/deploy-relay/.env`, set `HOST=127.0.0.1` and use local mock endpoints. Start it from the root with `node --env-file=apps/deploy-relay/.env apps/deploy-relay/src/server.mjs`. With variables already exported, use `npm start -w @bdkinc/deploy-relay`. Open `http://127.0.0.1:8787/health` to check the process and active and queued IDs. Both IDs are null when idle. This endpoint does not test credentials or upstream connectivity.

## Configuration

| Variable | Purpose |
| --- | --- |
| `HOST`, `PORT` | Listener defaults to `0.0.0.0` on port `8787`. |
| `WORDPRESS_URL` | Required CMS base URL for the status callback. The Compose profile defaults it to `WP_HOME`. |
| `BDK_DEPLOY_HOOK_TOKEN` | Required Bearer token shared with the WordPress scheduler. |
| `BDK_DEPLOY_CALLBACK_SECRET` | Required separate Bearer secret shared with WordPress for callbacks. |
| `DOKPLOY_DEPLOY_URL` | Required rebuild webhook URL or comma-separated list. Treat URLs as secrets. Hooks run in list order with a 30-second timeout each. The first failure stops the run. |
| `DOKPLOY_DEPLOY_TOKEN`, `DOKPLOY_DEPLOY_METHOD` | Optional Bearer token and method (default `POST`) shared by all listed hooks. Use only trusted destinations. |
| `SITE_HEALTH_URL` | Required public, uncached main-site `/api/health` URL. Only this site is verified, even when triggering additional review apps. |
| `HEALTH_POLL_INTERVAL_MS` | Time between probes, default 5000 ms. |
| `HEALTH_TIMEOUT_MS` | Polling deadline after triggers succeed, default 600000 ms. |
| `HEALTH_MIN_WAIT_MS` | Minimum wait without a baseline, default 15000 ms. At least one poll interval always elapses. |

Use final URLs without redirects and HTTPS outside the private network. In WordPress set `BDK_DEPLOY_HOOK_URL=http://deploy-relay:8787/webhook` for the [Dokploy Compose profile](../../guides/deployment/dokploy-traefik.md#publish-flow-and-completion-reporting). Keep all secrets in protected environment settings.

## Request and recovery

`POST /webhook` requires the hook token in the Bearer authorization header and a WordPress `X-BDK-Deployment-ID`. The relay ignores body content and accepts at most 16 KiB. Missing configuration returns 500. A 202 response acknowledges receipt and indicates whether the ID was queued. The relay retains just the newest pending ID while the active run completes.

Before triggering, the relay samples the site's `startedAt` and sends `building` to WordPress. With a baseline, a healthy response must show a different start time. Without one, the grace period reduces the risk of accepting the old site but cannot prove replacement. A process restart can also change the marker. The relay reports `live` or `failed` and ignores stale callback responses (409).

The queue is in memory. SIGINT and SIGTERM stop new connections and allow accepted work to finish. Allow sufficient stop time for both runs or wait for idle before maintenance. After an abrupt restart, check Dokploy and WordPress for unfinished work and retry as needed. If a hook times out, Dokploy may still be building. Configure host-side serialization to prevent late builds from overwriting newer content.
