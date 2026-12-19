import { Router } from 'express';
import { z } from 'zod';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { ok } from '../utils/api-response';
import { source } from '../database/data-source';
import { EmailLog } from '../entities/access-grant.entity';
import { idParams, listFields } from '../validators/common.validator';
import { templates, preview, retryEmail, testEmail } from '../services/notification.service';
const router = Router();
const admin = [auth, permit({ superOnly: true })];
router.get('/email-templates', ...admin, (_req, res) => ok(res, 'Templates', templates.options));
router.get('/email-templates/:key', ...admin, (req, res) =>
  ok(res, 'Preview', preview(templates.parse(req.params.key))),
);
router.post('/email-templates/:key/test', ...admin, async (req, res) => {
  z.strictObject({}).parse(req.body ?? {});
  await testEmail(req.account!, templates.parse(req.params.key));
  ok(res, 'Sent');
});
router.get('/email-logs', ...admin, async (req, res) => {
  const { page, limit } = z
    .strictObject({ page: listFields.page, limit: listFields.limit.default(30) })
    .parse(req.query);
  ok(
    res,
    'Email logs',
    await source.manager.find(EmailLog, {
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  );
});
router.post('/email-logs/:id/retry', ...admin, async (req, res) => {
  await retryEmail(idParams.parse(req.params).id);
  ok(res, 'Retried');
});
export default router;
