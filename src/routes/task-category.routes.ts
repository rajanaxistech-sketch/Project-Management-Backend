import { Router, RequestHandler } from 'express';
import { z } from 'zod';
import { taskCategoryKey, actionTrackerKey } from '../constants/permissions';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import { uuid } from '../validators/common.validator';
import * as v from '../validators/task-category.validator';
import { project, write } from '../services/project-access.service';
import * as service from '../services/task-category.service';
import { ok } from '../utils/api-response';
import { paginate } from '../utils/pagination';
const router = Router({ mergeParams: true });
const params = z.strictObject({ projectId: uuid });
const categoryId = validate(params.extend({ categoryId: uuid }), 'params', 'INVALID_REQUEST');
const view = taskCategoryKey + '.view';
const manage = (action: string) => permit({ all: [view, taskCategoryKey + '.' + action] });
router.use(auth, validate(params, 'params', 'INVALID_REQUEST'), async (req, res, next) => {
  await project(req.access!, res.locals.params.projectId);
  res.locals.duplicateCode = service.duplicate;
  next();
});
const read: RequestHandler = async (req, res) => {
  const { projectId, categoryId } = res.locals.params;
  const q = res.locals.query ?? v.list.parse({});
  const { rows, total } = await service.read(req.access!, projectId, q, categoryId);
  ok(
    res,
    'Task categories.',
    categoryId ? rows[0] : rows,
    200,
    categoryId ? undefined : paginate(q.page, q.limit, total),
  );
};
const change: RequestHandler = async (req, res) => {
  const { projectId, categoryId } = res.locals.params;
  const result = await write(req.access!, res.locals.policy, projectId, (m, current) =>
    service.save(
      m,
      current,
      projectId,
      categoryId,
      req.method === 'DELETE' ? null : res.locals.body,
    ),
  );
  ok(res, 'Task category saved.', result, categoryId ? 200 : 201);
};
const name = validate(v.category, 'body', 'TASK_CATEGORY_NAME_INVALID');
router.get(
  '/dropdown',
  permit({ any: [view, actionTrackerKey + '.view'] }),
  validate(v.dropdown, 'query'),
  async (_req, res) => {
    ok(
      res,
      'Task category options.',
      await service.options(res.locals.params.projectId, res.locals.query.search),
    );
  },
);
router.get(
  '/',
  permit({ all: [view] }),
  validate(v.list, 'query', 'TASK_CATEGORY_INVALID_FILTER'),
  read,
);
router.post('/', manage('create'), name, change);
router.get('/:categoryId/usage', permit({ all: [view] }), categoryId, read);
router.get('/:categoryId', permit({ all: [view] }), categoryId, read);
router.patch(
  '/:categoryId/status',
  manage('change_status'),
  categoryId,
  validate(v.status, 'body', 'TASK_CATEGORY_INVALID_STATUS'),
  change,
);
router.patch('/:categoryId', manage('edit'), categoryId, name, change);
router.delete('/:categoryId', manage('delete'), categoryId, change);
export default router;
