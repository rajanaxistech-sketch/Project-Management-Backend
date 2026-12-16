import { Router } from 'express';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { list } from '../controllers/project.controller';
import { PROJECT_ASSIGN } from '../constants/permissions';
export default Router()
  .get('/me/projects', auth, list)
  .get(
    '/settings/projects/dropdown',
    auth,
    permit({ superOnly: true, all: [PROJECT_ASSIGN] }),
    list,
  );
