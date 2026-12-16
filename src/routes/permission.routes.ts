import { Router } from 'express';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import * as c from '../controllers/permission.controller';
export default Router()
  .use(auth)
  .get('/', permit({ all: ['settings.roles.manage_permissions'] }), c.catalog)
  .get('/me', c.mine)
  .get('/menus', c.hierarchy);
