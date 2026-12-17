import { Router, RequestHandler } from 'express';
import { z } from 'zod';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import { spreadsheet } from '../middlewares/spreadsheet.middleware';
import { uuid, idParams } from '../validators/common.validator';
import { actionTrackerKey } from '../constants/permissions';
import * as c from '../controllers/action-tracker.controller';
import * as v from '../validators/action-tracker.validator';
const file = spreadsheet(
  /\.(xlsx|xls|xlsm|xlsb|ods|csv)$/i,
  new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.ms-excel.sheet.macroenabled.12',
    'application/vnd.ms-excel.sheet.binary.macroenabled.12',
    'application/vnd.oasis.opendocument.spreadsheet',
    'text/csv',
    'application/csv',
    'text/plain',
    'application/octet-stream',
    'application/zip',
    '',
  ]),
  'Only .xlsx, .xls, .xlsm, .xlsb, .ods, and .csv files are supported.',
);
const parse =
  (schema: z.ZodType | typeof v.createSchema, key: 'body' | 'query' = 'body'): RequestHandler =>
  (req, res, next) => {
    const result = (typeof schema === 'function' ? schema() : schema).safeParse(req[key] ?? {});
    if (!result.success) {
      const issue = result.error.issues[0],
        field = String(issue.path[0]);
      res.locals.validationCode =
        field === 'notes' &&
        (!req.body?.notes || (typeof req.body.notes === 'string' && !req.body.notes.trim()))
          ? 'ACTION_UPDATE_REQUIRED'
          : v.code(field, issue.message);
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
router.get('/settings', c.read('settings'));
router.put('/settings', edit, parse(v.settings), c.change('settings'));
router.get('/', query, c.read('list'));
router.post('/', create, parse(v.createSchema), c.change('create'));
router.get('/summary', query, c.read('summary'));
router.get('/dropdowns', c.read('dropdowns'));
router.get('/excel/template', c.read('template'));
router.get('/excel/export', query, c.read('export'));
router.post('/excel/preview', create, file, parse(v.upload), c.receive(false));
router.post('/excel/import', create, file, parse(v.upload), c.receive(true));
router.patch('/bulk/status', status, parse(v.bulkStatus), c.change('edit', true));
router.patch('/bulk/assign', edit, parse(v.bulkAssign), c.change('edit', true));
router.delete('/bulk/delete', remove, parse(v.remove), c.change('delete', true));
router.get('/:id', params, c.read('details'));
router.patch('/:id', edit, params, parse(v.edit), c.change('edit'));
router.delete('/:id', remove, params, parse(z.strictObject({})), c.change('delete'));
router.patch('/:id/status', status, params, parse(v.change), c.change('edit'));
router.patch('/:id/assign', edit, params, parse(v.assign), c.change('edit'));
router.patch('/:id/due-date', edit, params, parse(v.due), c.change('edit'));
router.post('/:id/updates', edit, params, parse(v.update), c.change('update'));
router.get('/:id/updates', params, parse(v.page, 'query'), c.read('history'));
export default router;
