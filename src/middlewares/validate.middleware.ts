import { RequestHandler } from 'express';
import { z } from 'zod';
export const validate =
  (schema: z.ZodType, field: 'body' | 'params' | 'query' = 'body', code?: string): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req[field]);
    if (!result.success) {
      res.locals.validationCode = code;
      throw result.error;
    }
    res.locals[field] = result.data;
    next();
  };
