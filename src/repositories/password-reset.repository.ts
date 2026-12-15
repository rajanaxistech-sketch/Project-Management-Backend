import { EntityManager, IsNull } from 'typeorm';
import { source } from '../database/data-source';
import { User } from '../entities/user.entity';
import { PasswordReset } from '../entities/password-reset.entity';
import { lockAccount } from './user.repository';
const repo = source.getRepository(PasswordReset);
export const resets = {
  async issue(user: User, tokenHash: string, expiresAt: Date) {
    return source.transaction(async (m) => {
      const current = await lockAccount(m, user.id);
      if (!current || current.tokenVersion !== user.tokenVersion) return false;
      await m.insert(PasswordReset, { user: { id: user.id }, tokenHash, expiresAt });
      return true;
    });
  },
  find: (tokenHash: string) => repo.findOne({ where: { tokenHash }, relations: { user: true } }),
  async replace(
    id: string,
    password: string,
    check: (user: User, manager: EntityManager) => void | Promise<void>,
  ) {
    return source.transaction(async (m) => {
      const user = await lockAccount(m, id);
      if (!user) return false;
      await check(user, m);
      await m.update(User, id, { password, tokenVersion: user.tokenVersion + 1 });
      await invalidate(m, id);
      return true;
    });
  },
};
export const readReset = (m: EntityManager, tokenHash: string) =>
  m.findOneBy(PasswordReset, { tokenHash });
export const invalidate = (m: EntityManager, id: string) =>
  m.update(PasswordReset, { user: { id }, usedAt: IsNull() }, { usedAt: new Date() });
