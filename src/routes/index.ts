import { Router } from 'express';
import auth from './auth.routes';
import roles from './role.routes';
import permissions from './permission.routes';
import passwords from './password.routes';
import projects from './project.routes';
import users, { legacy } from './user.routes';
import health from './health.routes';
export default Router()
  .use(health)
  .use('/auth', auth)
  .use('/settings/users', users)
  .use('/settings/roles', roles)
  .use('/settings/permissions', permissions)
  .use(passwords)
  .use(projects)
  .use(legacy);
