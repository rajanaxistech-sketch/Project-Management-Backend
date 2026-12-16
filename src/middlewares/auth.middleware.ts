import { resolveAccess } from '../services/access.service';
import { RequestHandler } from 'express';
import { authenticate } from '../services/auth.service';
export const auth: RequestHandler = async (req, res, next) => {
  req.account = await authenticate(
    /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '',
  );
  req.access = await resolveAccess(req.account);
  next();
};
