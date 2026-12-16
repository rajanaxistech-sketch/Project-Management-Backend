import { RequestHandler } from 'express';
import { deny } from '../services/access.service';
export const projectAccess =
  (field: 'params' | 'query' | 'body' = 'params', optional = false): RequestHandler =>
  (req, res, next) => {
    const id = res.locals[field]?.projectId;
    if (!(optional && id === undefined) && !req.access!.projects.some((p) => p.id === id)) deny();
    next();
  };
