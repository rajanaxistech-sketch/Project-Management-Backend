import { RequestHandler } from 'express';
import { Policy } from '../interfaces/access.interface';
import { authorize } from '../services/access.service';
export const permit =
  (policy: Policy): RequestHandler =>
  (req, res, next) => {
    authorize(req.access!, policy);
    res.locals.policy = policy;
    next();
  };
