import { RequestHandler } from 'express';
import { RoleName } from '../enums/role.enum';
import { ApiError } from '../utils/api-error';
export const allow =
  (...roles: RoleName[]): RequestHandler =>
  (req, res, next) => {
    if (!req.account || !roles.includes(req.account.role.name))
      throw new ApiError(403, 'Access denied');
    next();
  };
