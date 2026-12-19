import { Access } from '../interfaces/access.interface';
import { source } from '../database/data-source';
import { User } from '../entities/user.entity';
import { EntityManager } from 'typeorm';
const repo = source.getRepository(User);
export const users = {
  byEmail: (email: string) =>
    repo
      .createQueryBuilder('u')
      .addSelect(['u.password', 'u.tokenVersion'])
      .leftJoinAndSelect('u.role', 'role')
      .where('u.email = :email', { email })
      .getOne(),
  session: (id: string, tokenVersion: number) =>
    repo
      .createQueryBuilder('u')
      .addSelect('u.tokenVersion')
      .innerJoinAndSelect('u.role', 'role')
      .where({ id, isActive: true, tokenVersion })
      .getOne(),
  login: (id: string, lastLoginAt: Date) => repo.update(id, { lastLoginAt }),
  logout: (id: string) => repo.increment({ id }, 'tokenVersion', 1),
};
export function lockAccount(m: EntityManager, id: string) {
  return m
    .createQueryBuilder(User, 'u')
    .addSelect(['u.tokenVersion', 'u.password'])
    .innerJoinAndSelect('u.role', 'role')
    .where({ id, isActive: true })
    .andWhere('role.isActive = :active', { active: true })
    .setLock('pessimistic_write')
    .getOne();
}

export function scopedUsers(a: Access) {
  const query = repo.createQueryBuilder('u').innerJoinAndSelect('u.role', 'role');
  if (!a.isSuperAdmin) {
    query.andWhere('u.companyId IS NULL');
    query.andWhere('role.isSystemRole=:system', { system: false });
    const ids = a.projects.map((p) => p.id);
    query.andWhere(
      'NOT EXISTS (SELECT 1 FROM user_projects scope WHERE scope.user_id=u.id' +
        (ids.length ? ' AND scope.project_id NOT IN (:...ids)' : '') +
        ')',
      { ids },
    );
  }
  return query;
}
