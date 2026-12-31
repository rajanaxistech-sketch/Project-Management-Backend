import { createHash } from 'node:crypto';
import { otpConfig } from '../config/env';
import { reveal } from '../services/reveal.service';
import { ok } from '../utils/api-response';
import { logger } from '../utils/logger';
import { uuid } from '../validators/common.validator';
import { Router, RequestHandler, ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { APP_ENV } from '../config/env';
import { source } from '../database/data-source';
import { PasswordAudit } from '../entities/password.entity';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as v from '../validators/password.validator';
import { status } from '../validators/project.validator';

import * as c from '../controllers/password.controller';
import { menu as categories } from '../services/password-category.service';
import { menu as passwords, checkProject } from '../services/project-password.service';
import { ApiError } from '../utils/api-error';

const secure: RequestHandler = (req, res, next) => {
  res.locals.credentialOperation = true;
  res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  if (APP_ENV === 'stage' && !req.secure)
    throw new ApiError(403, 'HTTPS required.', 'ACCESS_DENIED');
  next();
};
const body =
  (schema: z.ZodType): RequestHandler =>
  (req, res, next) => {
    if (req.body && Object.hasOwn(req.body, 'forwardedTo'))
      throw new ApiError(400, 'Forwarded To has been removed', 'FORWARDED_TO_REMOVED');
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = String(issue.path[0]);
      if (field === 'name' || field === 'link') {
        const value = req.body?.[field];
        const type = field === 'name' ? 'PASSWORD_CATEGORY_NAME' : 'PASSWORD_CATEGORY_LINK';
        if (value == null || (typeof value === 'string' && !value.trim()))
          throw new ApiError(400, 'Category ' + field + ' is required.', type + '_REQUIRED');
        if (
          field === 'link' &&
          typeof value === 'string' &&
          /^[a-z][a-z0-9+.-]*:/i.test(value.trim()) &&
          !/^https:/i.test(value.trim())
        )
          throw new ApiError(400, 'Login links require HTTPS.', 'UNSUPPORTED_LOGIN_LINK_PROTOCOL');
        throw new ApiError(
          400,
          field === 'link'
            ? 'Provide a valid HTTPS login URL without credentials or tokens.'
            : 'Provide a category name of 2 to 150 characters.',
          'INVALID_' + type,
        );
      }
      const codes: Record<string, string> = {
        categoryId: 'PASSWORD_CATEGORY',
        username: 'USERNAME',
        password: 'PASSWORD',
        newPassword: 'PASSWORD',
        twoFactorStatus: 'TWO_FACTOR_STATUS',
        accessAs: 'ACCESS_TYPE',
        accessGivenTo: 'ACCESS_RECIPIENT',
      };
      if (field === 'currentPassword')
        throw new ApiError(403, 'Verify your login password.', 'REAUTHENTICATION_REQUIRED');
      const type = codes[field];
      const missing = req.body?.[field] == null || req.body[field] === '';
      const code =
        issue.message === 'DUPLICATE_RECIPIENT'
          ? issue.message
          : !type
            ? 'INVALID_REQUEST'
            : missing && ['USERNAME', 'PASSWORD', 'PASSWORD_CATEGORY'].includes(type)
              ? type + '_REQUIRED'
              : 'INVALID_' + type;
      throw new ApiError(400, 'Invalid request.', code);
    }
    res.locals.body = result.data;
    next();
  };
const query = (schema: z.ZodType) => validate(schema, 'query', 'INVALID_REQUEST');
const rights = (menu: string, action?: string) =>
  permit({ all: [menu + 'view', ...(action ? [menu + action] : [])] });
const scope: RequestHandler = (req, res, next) => {
  if (!req.access!.isSuperAdmin || req.method === 'GET' || req.method === 'HEAD')
    checkProject(req.access!, res.locals.params.projectId);
  next();
};
const cat = Router({ mergeParams: true });
cat.use(secure, auth, validate(v.project, 'params', 'INVALID_REQUEST'), scope);
const id = validate(v.item, 'params', 'INVALID_PASSWORD_CATEGORY');
cat.get(
  '/dropdown',
  permit({ any: [categories + 'view', passwords + 'view'] }),
  query(v.dropdown),
  c.dropdown,
);
cat.get('/', rights(categories), query(v.categoryList), c.categories);
cat.post('/', rights(categories, 'create'), body(v.category), c.changeCategory);
cat.get('/:id/usage', rights(categories), id, c.categoryInfo(true));
cat.get('/:id', rights(categories), id, c.categoryInfo());
cat.patch(
  '/:id',
  rights(categories, 'edit'),
  id,
  body(v.categoryEdit),
  (req, res, next) => {
    if (
      res.locals.body.link &&
      (!res.locals.issuedAt || Math.abs(Date.now() / 1000 - res.locals.issuedAt) > 600)
    )
      throw new ApiError(
        403,
        'Sign in again before changing a login link.',
        'REAUTHENTICATION_REQUIRED',
      );
    next();
  },
  c.changeCategory,
);
cat.patch('/:id/status', rights(categories, 'change_status'), id, body(status), c.changeCategory);
cat.delete('/:id', rights(categories, 'delete'), id, body(z.strictObject({})), c.changeCategory);

const router = Router();
router.use('/projects/:projectId/password-categories', cat);
const root = '/projects/:projectId',
  base = root + '/passwords',
  item = base + '/:id';

const guard = (action?: string, single = false) => [
  secure,
  auth,
  rights(passwords, action),
  validate(single ? v.item : v.project, 'params', 'INVALID_REQUEST'),
  scope,
];
const limit = (credential = false) =>
  rateLimit({
    windowMs: 300000,
    limit: credential ? 10 : 20,
    keyGenerator: (req, res) =>
      credential ? res.locals.params.projectId + '/' + res.locals.params.id : req.account!.id,
    handler: (_req, _res, next) =>
      next(new ApiError(429, 'Too many attempts.', 'PASSWORD_REVEAL_RATE_LIMITED')),
  });
const perUser = limit();
const denied =
  (action: string): ErrorRequestHandler =>
  async (err, req, _res, next) => {
    try {
      await source.manager.insert(PasswordAudit, {
        action,
        createdBy: req.account?.id,
        changedFields: [],
      });
    } catch (auditErr) {
      logger.error('PASSWORD_AUDIT', 'Denied credential audit unavailable', {
        action,
        userId: req.account?.id,
        err: auditErr,
      });
    }
    next(err);
  };
router.get(root + '/users/dropdown', ...guard('manage_access'), query(z.strictObject({})), c.users);
router.get(
  root + '/password-audit-logs',
  ...guard(),
  permit({ superOnly: true }),
  query(v.audit),
  c.history,
);
router.get(base, ...guard(), query(v.list), c.list);
router.post(base, ...guard('create'), body(v.create), c.change('create'));
router.get(item, ...guard(undefined, true), c.details);
router.get(item + '/history', ...guard(undefined, true), query(v.history), c.history);
router.patch(item, ...guard('edit', true), body(v.edit), c.change('edit'));
router.patch(item + '/status', ...guard('change_status', true), body(status), c.change('status'));
router.patch(
  item + '/password',
  ...guard('edit', true),
  perUser,
  body(v.replace),
  c.change('replace'),
  denied('PASSWORD_CHANGE_DENIED'),
);
router.delete(
  item,
  ...guard('delete', true),
  perUser,
  body(v.verify),
  c.change('delete'),
  denied('PASSWORD_DELETE_DENIED'),
);
router.get(item + '/access', ...guard(undefined, true), c.access);
router.put(item + '/access', ...guard('manage_access', true), body(v.grants), c.change('edit'));
const challenge = z.strictObject({ challengeId: uuid });
const sessionLimit = rateLimit({
  windowMs: 300000,
  limit: otpConfig.PASSWORD_OTP_WINDOW_LIMIT,
  keyGenerator: (req) => createHash('sha256').update(req.headers.authorization!).digest('hex'),
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many requests', 'OTP_RATE_LIMITED')),
});
const ipLimit = rateLimit({
  windowMs: 300000,
  limit: otpConfig.PASSWORD_OTP_IP_LIMIT,
  handler: (_req, _res, next) => next(new ApiError(429, 'Too many requests', 'OTP_RATE_LIMITED')),
});
for (const [path, schema] of Object.entries({
  'request-otp': z.strictObject({}),
  'resend-otp': challenge,
  'verify-otp': challenge.extend({
    otp: z
      .string()
      .regex(/^[0-9]+$/)
      .length(otpConfig.PASSWORD_OTP_LENGTH),
  }),
})) {
  router.post(
    item + '/reveal/' + path,
    ...guard('reveal', true),
    ipLimit,
    ...(path === 'verify-otp' ? [] : [sessionLimit]),
    body(schema),
    async (req: import('express').Request, res: import('express').Response) => {
      const { projectId, id } = res.locals.params;
      const data = await reveal(
        req.access!,
        res.locals.policy,
        projectId,
        id,
        req.headers.authorization!,
        res.locals.body,
      );
      ok(
        res,
        path === 'verify-otp' ? 'Verified' : 'Verification code sent to your registered email.',
        data,
      );
    },
    denied('PASSWORD_REVEAL_DENIED'),
  );
}
export default router;
