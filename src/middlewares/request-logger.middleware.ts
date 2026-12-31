import { randomUUID } from 'node:crypto';
import { RequestHandler } from 'express';
import { logger } from '../utils/logger';

export const requestLogger: RequestHandler = (req, res, next) => {
  const requestId = req.header('x-request-id')?.trim() || randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const userId = (req as { user?: { id?: string } }).user?.id;
    const meta = {
      requestId,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      ip: req.ip,
      userId,
    };

    if (res.statusCode >= 500) {
      logger.error('HTTP', 'Request failed with server error', meta);
    } else if (res.statusCode >= 400) {
      logger.warn('HTTP', 'Request completed with client error', meta);
    } else {
      logger.info('HTTP', 'Request completed', meta);
    }
  });

  next();
};
