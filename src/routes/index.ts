import { auth as session } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { filters } from '../services/statistics.service';
import { dashboard } from '../services/dashboard.service';
import { ok } from '../utils/api-response';
import approvals from './approval.routes';
import email from './email.routes';
import companies from './company.routes';
import { Router } from 'express';
import auth from './auth.routes';
import roles from './role.routes';
import permissions from './permission.routes';
import passwords from './password.routes';
import projects from './project.routes';
import users, { legacy } from './user.routes';
import health from './health.routes';
export default Router()
  .get(
    '/dashboard/:widget',
    session,
    permit({ all: ['project.dashboard.view'] }),
    async (req, res) => {
      res.locals.validationCode = 'INVALID_DASHBOARD_FILTER';
      ok(
        res,
        'Dashboard',
        await dashboard(req.access!, String(req.params.widget), filters.parse(req.query)),
      );
    },
  )
  .use(health)
  .use(companies)
  .use(email)
  .use('/approvals', approvals)
  .use('/auth', auth)
  .use('/settings/users', users)
  .use('/settings/roles', roles)
  .use('/settings/permissions', permissions)
  .use(passwords)
  .use(projects)
  .use(legacy);
