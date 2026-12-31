import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { QueryFailedError } from 'typeorm';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const requestId = res.locals.requestId as string | undefined;
  const userId = (req as { user?: { id?: string } }).user?.id;
  const reqMeta = {
    requestId,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userId,
  };

  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    logger.warn('HTTP', 'Validation failed', {
      ...reqMeta,
      status: 400,
      code: res.locals.validationCode,
      issues,
    });
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      code: res.locals.validationCode,
      errors: issues,
    });
    return;
  }
  let status = 500,
    message = 'Internal server error';
  if (err instanceof ApiError) {
    status = err.status;
    message = err.message;
  } else if (
    err instanceof QueryFailedError &&
    (err.driverError.code === '23505' ||
      [2601, 2627].includes(err.driverError.number ?? err.driverError.originalError?.info?.number))
  ) {
    status = 409;
    if (res.locals.duplicateCode) {
      logger.warn('HTTP', 'Duplicate record conflict', {
        ...reqMeta,
        status: 409,
        code: res.locals.duplicateCode,
        err,
      });
      res.status(409).json({
        success: false,
        message: 'Record already exists.',
        code: res.locals.duplicateCode,
      });
      return;
    }
    if (/^\/api\/v1\/(settings\/)?projects(?:\/|$)/.test(req.path)) {
      logger.warn('HTTP', 'Project name already exists', {
        ...reqMeta,
        status: 409,
        code: 'PROJECT_ALREADY_EXISTS',
        err,
      });
      res.status(409).json({
        success: false,
        message: 'Project name already exists.',
        code: 'PROJECT_ALREADY_EXISTS',
      });
      return;
    }
    message = 'Record already exists';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request too large';
  }

  const code =
    (err instanceof ApiError && err.code) ||
    (status >= 500 && res.locals.importingExcel ? 'EXCEL_IMPORT_FAILED' : undefined) ||
    (status >= 500 && res.locals.credentialOperation ? 'CREDENTIAL_OPERATION_FAILED' : undefined) ||
    (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'ACCESS_DENIED' : undefined);

  if (status >= 500) {
    logger.error('HTTP', message, { ...reqMeta, status, code, err });
  } else {
    logger.warn('HTTP', message, { ...reqMeta, status, code, err });
  }

  res
    .status(status)
    .json({ success: false, message, code, data: err instanceof ApiError ? err.data : undefined });
};
