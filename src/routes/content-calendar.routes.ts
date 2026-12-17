import { RequestHandler, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import { idParams, uuid } from '../validators/common.validator';
import { menu } from '../constants/content-calendar';
import { ApiError } from '../utils/api-error';
import * as v from '../validators/content-calendar.validator';
import * as c from '../controllers/content-calendar.controller';

const ALLOWED_SPREADSHEET_EXT = /\.(xlsx|xls|xlsm|xlsb|ods|csv)$/i;
const ALLOWED_SPREADSHEET_MIMES = new Set([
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
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 + 1, files: 1, fields: 4, fieldSize: 256, parts: 6 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    if (!ALLOWED_SPREADSHEET_EXT.test(file.originalname) || !ALLOWED_SPREADSHEET_MIMES.has(mime))
      return cb(
        new ApiError(
          415,
          'Only .xlsx, .xls, .xlsm, .xlsb, .ods, and .csv files are supported.',
          'INVALID_EXCEL_FILE',
        ),
      );
    cb(null, true);
  },
}).single('file');
const file: RequestHandler = (req, res, next) =>
  upload(req, res, (err) => {
    if (err instanceof ApiError) return next(err);
    if (err?.code === 'LIMIT_FILE_SIZE' || (req.file?.size ?? 0) > 5242880)
      return next(new ApiError(413, 'Maximum file size is 5 MB.', 'EXCEL_FILE_TOO_LARGE'));
    if (err) return next(new ApiError(400, 'Invalid multipart upload.', 'INVALID_EXCEL_FILE'));
    next();
  });
const parse =
  (schema: z.ZodType, key: 'body' | 'query' = 'body'): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req[key] ?? {});
    if (!result.success) {
      res.locals.validationCode =
        v.codes[String(result.error.issues[0].path[0])] ?? 'INVALID_REQUEST';
      throw result.error;
    }
    res.locals[key] = result.data;
    next();
  };
const permission = (action: string) => permit({ all: [menu + 'view', menu + action] });
const query = parse(v.list, 'query');
const params = validate(idParams.extend({ projectId: uuid }), 'params', 'INVALID_REQUEST');
const router = Router({ mergeParams: true });
router.use(
  auth,
  permit({ all: [menu + 'view'] }),
  validate(z.strictObject({ projectId: uuid }), 'params', 'INVALID_REQUEST'),
  c.guard,
);
router.get('/', query, c.read('list'));
router.post('/', permission('create'), parse(v.create), c.change('create'));
router.get('/dropdowns', c.read('dropdowns'));
router.get('/summary', query, c.read('summary'));
router.get('/calendar', query, c.read('calendar'));
router.get('/excel/template', c.read('template'));
router.get('/excel/export', query, c.read('export'));
router.post('/excel/preview', permission('create'), file, parse(v.upload), c.receive(false));
router.post('/excel/import', permission('create'), file, parse(v.upload), c.receive(true));
router.patch('/bulk/status', permission('change_status'), parse(v.bulk), c.change('status', true));
router.delete('/bulk/delete', permission('delete'), parse(v.remove), c.change('delete', true));
router.get('/:id', params, c.read('details'));
router.patch('/:id', permission('edit'), params, parse(v.edit), c.change('edit'));
router.delete('/:id', permission('delete'), params, c.change('delete'));
router.patch(
  '/:id/status',
  permission('change_status'),
  params,
  parse(v.change),
  c.change('status'),
);
router.patch('/:id/reschedule', permission('edit'), params, parse(v.move), c.change('move'));
export default router;
