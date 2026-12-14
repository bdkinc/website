import { createServer } from 'node:http';
import { createDeployRelay } from './relay.mjs';

const { PORT = '8787', HOST = '0.0.0.0' } = process.env;
const relay = createDeployRelay(process.env);
const server = createServer({ requestTimeout: 15000 }, relay.handle);
server.listen(Number(PORT), HOST, () => console.log(`Deploy relay listening on ${HOST}:${PORT}`));

function shutdown() {
  if (!server.listening) return;
  server.close(async () => {
    await relay.whenIdle();
    console.log('Deploy relay stopped');
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
