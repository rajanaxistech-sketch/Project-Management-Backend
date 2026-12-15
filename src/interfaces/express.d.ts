import type { User } from '../entities/user.entity';
declare global {
  namespace Express {
    interface Request {
      account?: User;
    }
  }
}
