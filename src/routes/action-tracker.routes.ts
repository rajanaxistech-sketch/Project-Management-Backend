import work from './work.routes';
import { Router, RequestHandler } from 'express';
import { z } from 'zod';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import { spreadsheet } from '../middlewares/spreadsheet.middleware';
import { uuid, idParams } from '../validators/common.validator';
import { actionTrackerKey } from '../constants/permissions';
import { ApiError } from '../utils/api-error';
import * as repo from '../repositories/action-tracker.repository';
import * as c from '../controllers/action-tracker.controller';
import * as v from '../validators/action-tracker.validator';
const file = spreadsheet(
  /\.xlsx$/i,
  new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
    'application/zip',
    '',
  ]),
  'Only XLSX is supported.',
);
const parse =
  (schema: z.ZodType, key: 'body' | 'query' = 'body'): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req[key] ?? {});
    if (!result.success) {
      const issue = result.error.issues[0],
        field = String(issue.path[0]);
      res.locals.validationCode =
        field === 'notes' &&
        (!req.body?.notes || (typeof req.body.notes === 'string' && !req.body.notes.trim()))
          ? 'ACTION_UPDATE_REQUIRED'
          : v.code(field, issue.message);
      const leaf = String(issue.path.at(-1));
      const value = issue.path.reduce<unknown>(
        (obj, key) => (obj && typeof obj === 'object' ? Reflect.get(obj, key) : undefined),
        req[key],
      );
      if (value === undefined || value === null) {
        const required: Record<string, string> = {
          estimatedHours: 'ESTIMATED_HOURS_REQUIRED',
          priority: 'PRIORITY_REQUIRED',
          dueDate: 'DUE_DATE_REQUIRED',
        };
        res.locals.validationCode = required[leaf] ?? res.locals.validationCode;
      }
      throw result.error;
    }
    res.locals[key] = result.data;
    next();
  };
const permission = (action: string) =>
  permit({ all: [actionTrackerKey + '.view', actionTrackerKey + '.' + action] });
const edit = permission('edit'),
  create = permission('create'),
  remove = permission('delete'),
  status = permission('change_status');
const query = parse(v.list, 'query'),
  params = validate(idParams.extend({ projectId: uuid }), 'params', 'INVALID_REQUEST');
const router = Router({ mergeParams: true });
router.use(
  auth,
  permit({ all: [actionTrackerKey + '.view'] }),
  validate(z.strictObject({ projectId: uuid }), 'params', 'INVALID_REQUEST'),
  c.guard,
);
router.use(work);
const admin: RequestHandler = (req, res, next) => {
  const ctx = repo.context(res.locals.project, req.access!);
  if (!ctx.manager) {
    throw new ApiError(403, 'Manager access required.', 'ACTION_EDIT_RESTRICTED');
  }
  next();
};
const requestId = validate(
  z.strictObject({ projectId: uuid, requestId: uuid }),
  'params',
  'INVALID_REQUEST',
);
router.get('/assignees', parse(v.list, 'query'), c.read('assignees'));
router.get('/retask-requests', parse(v.requests, 'query'), c.read('requests'));
router.get('/retask-requests/:requestId', requestId, c.read('request'));
router.patch(
  '/retask-requests/:requestId/approve',
  admin,
  requestId,
  parse(v.approve),
  c.change('approve'),
);
router.patch(
  '/retask-requests/:requestId/reject',
  admin,
  requestId,
  parse(v.reject),
  c.change('reject'),
);
router.patch(
  '/retask-requests/:requestId/withdraw',
  edit,
  requestId,
  parse(z.strictObject({})),
  c.change('withdraw'),
);
router.get('/settings', admin, c.read('settings'));
router.put('/settings', admin, parse(v.settings), c.change('settings'));
router.get('/', query, c.read('list'));
router.post('/', create, parse(v.createSchema), c.change('create'));
router.get('/summary', query, c.read('summary'));
router.get('/dropdowns', c.read('dropdowns'));
router.get('/excel/template', admin, c.read('template'));
router.get('/excel/export', admin, query, c.read('export'));
router.post('/excel/preview', admin, file, parse(v.upload), c.receive(false));
router.post('/excel/import', admin, file, parse(v.upload), c.receive(true));
router.patch('/bulk/status', admin, parse(v.bulkStatus), c.change('status', true));
router.patch('/bulk/assign', admin, parse(v.bulkAssign), c.change('assign', true));
router.delete('/bulk/delete', admin, parse(v.remove), c.change('delete', true));
router.get('/:id', params, c.read('details'));
router.patch('/:id', edit, params, parse(v.edit), c.change('edit'));
router.delete('/:id', remove, params, parse(z.strictObject({})), c.change('delete'));
router.patch('/:id/status', status, params, parse(v.change), c.change('status'));
router.patch('/:id/assign', admin, params, parse(v.assign), c.change('assign'));
router.patch('/:id/due-date', admin, params, parse(v.due), c.change('due'));
router.post('/:id/updates', edit, params, parse(v.update), c.change('update'));
router.get('/:id/updates', params, parse(v.page, 'query'), c.read('history'));
router.patch('/:id/estimation', admin, params, parse(v.estimation), c.change('estimation'));
router.patch('/:id/reopen', admin, params, parse(v.reopen), c.change('reopen'));
router.post('/:id/retask-requests', edit, params, parse(v.request), c.change('request'));
router.get('/:id/retask-requests', params, parse(v.requests, 'query'), c.read('requests'));
router.get('/:id/history', params, parse(v.page, 'query'), c.read('timeline'));
export default router;
