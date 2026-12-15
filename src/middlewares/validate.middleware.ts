import { RequestHandler } from 'express';
import { z } from 'zod';
export const validate =
  (schema: z.ZodType, field: 'body' | 'params' | 'query' = 'body'): RequestHandler =>
  (req, res, next) => {
    res.locals[field] = schema.parse(req[field]);
    next();
  };
