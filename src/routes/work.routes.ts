import { Router, RequestHandler } from 'express';
import { z } from 'zod';
import { uuid, listFields } from '../validators/common.validator';
import { actionTrackerKey } from '../constants/permissions';
import { write } from '../services/project-access.service';
import { context, records, scope } from '../repositories/action-tracker.repository';
import { ActionWorkLog as Log } from '../entities/work.entity';
import { source } from '../database/data-source';
import { ApiError } from '../utils/api-error';
import { ok } from '../utils/api-response';
import { today } from '../utils/action-tracker-flag';
import { workSummary } from '../services/statistics.service';
const router = Router({ mergeParams: true });
const fields = z.strictObject({
  hours: z
    .number()
    .positive()
    .max(24)
    .refine((n) => Number(n.toFixed(2)) === n),
  workDate: z.iso.date().refine((d) => d <= today()),
  description: z.string().trim().max(2000).optional(),
});
const params = z.strictObject({ projectId: uuid, id: uuid, logId: uuid.optional() });
const deny = () => new ApiError(403, 'Work log access denied', 'WORK_LOG_ACCESS_DENIED');
router.get(['/work-summary', '/employee-work-summary'], async (req, res) => {
  ok(
    res,
    'Hours',
    await workSummary(req.access!, res.locals.project.id, req.query, req.path.includes('employee')),
  );
});
router.get('/:id/work-logs', async (req, res) => {
  const { id, projectId } = params.parse(req.params),
    c = context(res.locals.project, req.access!);
  if (c.client) throw deny();
  const { page, limit } = z
    .strictObject({ page: listFields.page, limit: listFields.limit.default(30) })
    .parse(req.query);
  const b = source.manager
    .createQueryBuilder(Log, 'l')
    .innerJoin('l.action', 'a')
    .where({ actionId: id, projectId })
    .andWhere(scope(c), { actor: c.user });
  if (!c.admin) b.andWhere({ userId: c.user });
  ok(
    res,
    'Work logs',
    await b
      .orderBy('l.workDate', 'DESC')
      .addOrderBy('l.id')
      .skip((page - 1) * limit)
      .take(limit)
      .getMany(),
  );
});
const change: RequestHandler = async (req, res) => {
  const { id: actionId, projectId, logId } = params.parse(req.params);
  const remove = req.method === 'DELETE';
  const parsed = (
    logId ? fields.partial().refine((x) => Object.keys(x).length > 0) : fields
  ).safeParse(req.body);
  if (!remove && !parsed.success)
    throw new ApiError(
      422,
      'Invalid work entry',
      parsed.error.issues[0].path[0] === 'workDate' ? 'INVALID_WORK_DATE' : 'INVALID_WORK_HOURS',
    );
  const result = await write(
    req.access!,
    { all: [actionTrackerKey + '.view'] },
    projectId,
    async (m, a) => {
      const c = context(res.locals.project, a);
      if (c.client || (!c.admin && !c.has('work'))) throw deny();
      const [action] = await records(m, c, [actionId]);
      if (action.status === 'CANCELLED' && !c.admin) throw deny();
      const row = logId
        ? await m.findOneBy(Log, { id: logId, actionId, projectId })
        : m.create(Log, { projectId, actionId, userId: c.user, createdBy: c.user });
      if (!row) throw new ApiError(404, 'Work log unavailable', 'WORK_LOG_NOT_FOUND');
      if (
        (!logId && (action.ownerId !== c.user || action.status === 'CANCELLED')) ||
        (!c.admin && row.userId !== c.user)
      )
        throw deny();
      row.updatedBy = c.user;
      if (remove) {
        row.deletedBy = c.user;
        row.deletedAt = new Date();
      } else {
        Object.assign(row, parsed.data);
        // The shared transaction access lock serializes all projects for this employee.
        const sum = m
          .createQueryBuilder(Log, 'l')
          .select('SUM(l.hours)', 'hours')
          .where({ userId: row.userId })
          .andWhere('l.workDate=:date', { date: row.workDate });
        if (logId) sum.andWhere('l.id<>:logId', { logId });
        if (
          Math.round(Number((await sum.getRawOne()).hours) * 100) + Math.round(row.hours * 100) >
          2400
        )
          throw new ApiError(409, 'Daily total exceeds 24 hours', 'DAILY_WORK_HOURS_EXCEEDED');
      }
      return m.save(row);
    },
  );
  ok(res, 'Work entry saved', result, logId ? 200 : 201);
};
router.post('/:id/work-logs', change);
router.patch('/:id/work-logs/:logId', change);
router.delete('/:id/work-logs/:logId', change);
export default router;
