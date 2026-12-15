import { app } from './app';
import { source } from './database/data-source';
import { appConfig, APP_ENV } from './config/env';
import { transport } from './config/mail';
import { createServer } from 'node:http';
async function start() {
  await source.initialize();
  const { PORT } = appConfig();
  if (!transport) console.warn('SMTP disabled. Password recovery is unavailable.');
  const server = createServer(app);
  server.once('error', async (error) => {
    console.error(error.message);
    await source.destroy();
    process.exitCode = 1;
  });
  server.listen(PORT, '127.0.0.1', () => console.log(APP_ENV, 'API listening on', PORT));
  function stop() {
    server.close(async () => {
      if (source.isInitialized) await source.destroy();
    });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
start().catch((e) => {
  console.error('Startup failed:', e.message);
  process.exitCode = 1;
});
