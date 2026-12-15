import { Router } from 'express';
import auth from './auth.routes';
import users from './user.routes';
import health from './health.routes';
export default Router().use(health).use('/auth', auth).use(users);
