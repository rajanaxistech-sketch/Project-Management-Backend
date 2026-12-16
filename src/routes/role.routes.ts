import { Router } from 'express';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as c from '../controllers/role.controller';
import * as v from '../validators/role.validator';
import { status } from '../validators/user.validator';
import { idParams } from '../validators/common.validator';
const router = Router();
const id = validate(idParams, 'params');
const guard = (...actions: string[]) => permit({ any: actions.map((x) => 'settings.roles.' + x) });
router.use(auth);
router.get('/', guard('view'), validate(v.list, 'query'), c.list);
router.post('/', guard('create'), validate(v.create), c.change);
router.get(
  '/dropdown',
  permit({ any: ['settings.roles.view', 'settings.users.assign_role'] }),
  c.dropdown,
);
router.get('/:id', guard('view'), id, c.find);
router.patch('/:id', guard('edit'), id, validate(v.edit), c.change);
router.delete('/:id', guard('delete'), id, c.change);
router.patch('/:id/status', guard('change_status'), id, validate(status), c.change);
router.get('/:id/permissions', guard('view', 'manage_permissions'), id, c.permissions);
router.put('/:id/permissions', guard('manage_permissions'), id, validate(v.permissions), c.change);
export default router;
