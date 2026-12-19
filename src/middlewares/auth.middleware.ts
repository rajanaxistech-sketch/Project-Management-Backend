import { ApiError } from '../utils/api-error';
import { resolveAccess } from '../services/access.service';
import { RequestHandler } from 'express';
import { authenticate } from '../services/auth.service';
export const auth: RequestHandler = async (req, res, next) => {
  req.account = await authenticate(
    /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '',
    (issuedAt) => {
      res.locals.issuedAt = issuedAt;
    },
  );
  req.access = await resolveAccess(req.account);
  const id = String(req.params.projectId ?? '').toLowerCase();
  if (id) {
    const selected = req.access.projects.find((p) => p.id === id);
    for (const company of [req.query.companyId, req.body?.companyId]) {
      if (
        company !== undefined &&
        (!selected || selected.companyId !== String(company).toLowerCase())
      )
        throw new ApiError(403, 'Project company mismatch', 'PROJECT_COMPANY_MISMATCH');
    }
  }
  next();
};
