import { Router } from 'express';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as c from '../controllers/project.controller';
import * as v from '../validators/project.validator';
import { idParams } from '../validators/common.validator';
import { PROJECT_ASSIGN } from '../constants/permissions';
import { master } from '../services/project.service';

const id = validate(idParams, 'params', 'INVALID_PROJECT_ID');
const name = validate(v.name, 'body', 'INVALID_PROJECT_NAME');
const router = Router();
router.get('/me/projects', auth, c.dropdown);
router.get(
  '/settings/projects/dropdown',
  auth,
  permit({ superOnly: true, all: [PROJECT_ASSIGN] }),
  c.dropdown,
);
router.get('/projects/dropdown', auth, c.dropdown);
const admin = Router();
admin.use(auth, permit(master));
admin.get('/', validate(v.list, 'query'), c.list);
admin.post(
  '/',
  (req, res, next) =>
    validate(v.create, 'body', req.body?.companyId ? 'INVALID_PROJECT_NAME' : 'COMPANY_REQUIRED')(
      req,
      res,
      next,
    ),
  c.create,
);
admin.get('/:id', id, c.details);
admin.get('/:id/usage', permit({ superOnly: true }), id, c.usage);
admin.patch('/:id', id, name, c.change);
admin.patch('/:id/status', id, validate(v.status, 'body', 'INVALID_PROJECT_STATUS'), c.change);
admin.delete('/:id', id, c.change);
router.use(['/projects', '/settings/projects'], admin);
export default router;
