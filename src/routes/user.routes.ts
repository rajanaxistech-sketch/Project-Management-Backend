import { effective } from '../services/user.service';
import { ok } from '../utils/api-response';
import { Router } from 'express';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { projectAccess } from '../middlewares/project.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as c from '../controllers/user.controller';
import { legacy as roles } from '../controllers/role.controller';
import * as v from '../validators/user.validator';
import { idParams } from '../validators/common.validator';
import { PROJECT_ASSIGN } from '../constants/permissions';
const id = validate(idParams, 'params');
const guard = (...actions: string[]) => permit({ all: actions.map((x) => 'settings.users.' + x) });
const router = Router();
router.use(auth);
router.get('/', guard('view'), validate(v.list, 'query'), projectAccess('query', true), c.list);
router.get('/dropdown', guard('view'), c.dropdown);
router.post('/', guard('create', 'assign_role'), validate(v.newAccount), c.create);
router.get('/:id', guard('view'), id, c.find);
router.patch('/:id', guard('edit'), id, validate(v.update), c.edit());
router.patch('/:id/status', guard('change_status'), id, validate(v.status), c.edit());
router.patch('/:id/reset-password', guard('reset_password'), id, validate(v.reset), c.edit());
router.put('/:id/role', guard('assign_role'), id, validate(v.role), c.edit());
router.put(
  '/:id/projects',
  permit({ superOnly: true, all: [PROJECT_ASSIGN] }),
  id,
  validate(v.projects),
  c.edit(),
);
router.delete('/:id', guard('delete'), id, c.edit('delete'));
export default router;
export const legacy = Router();
const admin = [auth, permit({ superOnly: true })];
for (const [r, path] of [
  [router, '/:id'],
  [legacy, '/users/:id'],
] as const) {
  r.patch(
    path + '/company',
    auth,
    permit({ superOnly: true, all: ['settings.users.edit'] }),
    id,
    validate(v.company),
    c.edit(),
  );
  r.get(
    path + '/access',
    auth,
    permit({ superOnly: true, all: ['settings.users.view'] }),
    id,
    async (_req, res) => ok(res, 'Effective access', await effective(res.locals.params.id)),
  );
}
legacy.get('/roles', ...admin, roles);
legacy.get(
  '/users',
  ...admin,
  validate(v.legacyList, 'query'),
  projectAccess('query', true),
  c.list,
);
legacy.post('/users', ...admin, validate(v.create), c.create);
legacy.get('/users/:id', ...admin, id, c.find);
legacy.patch('/users/:id', ...admin, id, validate(v.edit), c.edit());
legacy.patch('/users/:id/status', ...admin, id, validate(v.status), c.edit());
