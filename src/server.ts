import { app } from './app';
import { source } from './database/data-source';
import { appConfig, APP_ENV, mailConfig } from './config/env';
import { transport } from './config/mail';
import { logger } from './utils/logger';
import { createServer } from 'node:http';

process.on('unhandledRejection', (reason) => {
  logger.fatal('PROCESS', 'Unhandled promise rejection', { err: reason });
});

process.on('uncaughtException', (err) => {
  logger.fatal('PROCESS', 'Uncaught exception', { err });
  process.exitCode = 1;
});

async function start() {
  await source.initialize();
  const { PORT } = appConfig();
  if (!transport) {
    logger.warn('SMTP', 'SMTP disabled. Password recovery and email notifications are unavailable.');
  } else {
    const smtp = mailConfig();
    void transport
      .verify()
      .then(() => {
        logger.info('SMTP', 'SMTP transport verified', {
          host: smtp?.SMTP_HOST,
          port: smtp?.SMTP_PORT,
          secure: smtp?.SMTP_SECURE ?? smtp?.SMTP_PORT === 465,
        });
      })
      .catch((err) => {
        logger.error('SMTP', 'SMTP transport verification failed', {
          host: smtp?.SMTP_HOST,
          port: smtp?.SMTP_PORT,
          secure: smtp?.SMTP_SECURE ?? smtp?.SMTP_PORT === 465,
          err,
        });
      });
  }
  const server = createServer(app);
  server.once('error', async (error) => {
    logger.fatal('STARTUP', 'HTTP server error', { err: error });
    await source.destroy();
    process.exitCode = 1;
  });
  server.listen(PORT, '127.0.0.1', () =>
    logger.info('STARTUP', `${APP_ENV} API listening on ${PORT}`, { env: APP_ENV, port: PORT }),
  );
  function stop() {
    server.close(async () => {
      if (source.isInitialized) await source.destroy();
    });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
start().catch((e) => {
  logger.fatal('STARTUP', 'Startup failed', { err: e });
  process.exitCode = 1;
});
