import { Router } from 'express';
import { z } from 'zod';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import * as service from '../services/approval.service';
import { uuid, idParams, listFields } from '../validators/common.validator';
import { ok } from '../utils/api-response';
import { source } from '../database/data-source';
import { reviews } from '../constants/action-tracker';
import { deny } from '../services/access.service';
const router = Router();
router.use(auth, permit({ all: [service.view] }));
router.post('/', async (req, res) => {
  res.locals.duplicateCode = 'APPROVAL_ALREADY_PENDING';
  ok(res, 'Submitted', await service.submit(req.access!, service.submission.parse(req.body)), 201);
});
router.get(['/', '/summary'], async (req, res) => {
  const q = z
    .strictObject({
      companyId: uuid.optional(),
      projectId: uuid.optional(),
      status: z.enum(reviews).optional(),
      module: service.modules.optional(),
      page: listFields.page,
      limit: listFields.limit.default(30),
    })
    .parse(req.query);
  const a = req.access!,
    ids = a.projects
      .filter(
        (p) =>
          (!q.companyId || p.companyId === q.companyId) && (!q.projectId || p.id === q.projectId),
      )
      .map((p) => p.id);
  if (!ids.length && (q.projectId || q.companyId)) deny();
  const b = service.queue(source.manager, a, ids);
  if (q.module) b.andWhere('v.module=:module', { module: q.module });
  if (q.status) b.andWhere('v.status=:status', { status: q.status });
  if (req.path === '/summary')
    b.select('v.status', 'status')
      .addSelect('v.module', 'module')
      .addSelect('COUNT(*)', 'total')
      .groupBy('v.module,v.status');
  else
    b.orderBy('v.created_at', 'DESC')
      .addOrderBy('v.id')
      .offset((q.page - 1) * q.limit)
      .limit(q.limit);
  ok(res, 'Approvals', await b.getRawMany());
});
router.get(['/:id', '/:id/history'], async (req, res) => {
  const row = await service.detail(source.manager, req.access!, idParams.parse(req.params).id);
  ok(
    res,
    'Approval',
    req.path.endsWith('/history')
      ? [
          { status: 'PENDING', previousStatus: null, at: row.requestedAt, actor: row.requestedBy },
          ...(row.status === 'PENDING'
            ? []
            : [
                {
                  status: row.status,
                  previousStatus: 'PENDING',
                  at: row.reviewedAt,
                  actor: row.reviewedBy ?? row.requestedBy,
                  remarks: row.remarks,
                },
              ]),
        ]
      : row,
  );
});
for (const kind of ['approve', 'reject', 'withdraw'] as const)
  router.patch('/:id/' + kind, async (req, res) => {
    const { remarks, reopen } = z
      .strictObject({
        remarks: z.string().trim().max(2000).optional(),
        reopen: z.boolean().optional(),
      })
      .parse(req.body ?? {});
    ok(
      res,
      'Decision saved',
      await service.decide(req.access!, idParams.parse(req.params).id, kind, remarks, reopen),
    );
  });
export default router;
