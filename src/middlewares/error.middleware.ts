import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { QueryFailedError } from 'typeorm';
import { ApiError } from '../utils/api-error';
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      code: res.locals.validationCode,
      errors: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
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
    if (/^\/api\/v1\/(settings\/)?projects(?:\/|$)/.test(req.path)) {
      res
        .status(409)
        .json({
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
  } else console.error(req.method, req.path, err.name, err.code);
  const code =
    (err instanceof ApiError && err.code) ||
    (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'ACCESS_DENIED' : undefined);
  res
    .status(status)
    .json({ success: false, message, code, data: err instanceof ApiError ? err.data : undefined });
};
