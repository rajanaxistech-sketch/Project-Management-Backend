import { source } from '../database/data-source';
import { User } from '../entities/user.entity';
import { UserQuery } from '../validators/user.validator';
import { RoleName } from '../enums/role.enum';
import { EntityManager, IsNull } from 'typeorm';
import { PasswordReset } from '../entities/password-reset.entity';
const repo = source.getRepository(User);
export const users = {
  find: (id: string) => repo.findOne({ where: { id }, relations: { role: true } }),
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
  async create(data: Pick<User, 'name' | 'email' | 'password' | 'role'>) {
    const result = await repo.insert(data);
    return result.identifiers[0].id as string;
  },
  login: (id: string, lastLoginAt: Date) => repo.update(id, { lastLoginAt }),
  logout: (id: string) => repo.increment({ id }, 'tokenVersion', 1),
  async list(q: UserQuery, limit: number) {
    const query = repo.createQueryBuilder('u').innerJoinAndSelect('u.role', 'role');
    if (q.search)
      query.andWhere('(u.name ILIKE :term OR u.email ILIKE :term)', { term: '%' + q.search + '%' });
    if (q.role) query.andWhere('role.name = :role', { role: q.role });
    if (q.isActive !== undefined) query.andWhere('u.isActive = :active', { active: q.isActive });
    return query
      .orderBy('u.' + q.sortBy, q.sortOrder)
      .addOrderBy('u.id', 'ASC')
      .skip((q.page - 1) * limit)
      .take(limit)
      .getManyAndCount();
  },
  edit(id: string, apply: (user: User | null, adminCount: number) => Promise<void>) {
    return source.transaction(async (m) => {
      // Serialize administrative edits so concurrent requests cannot remove both last admins.
      await m.query('SELECT pg_advisory_xact_lock(48215)');
      const user = await m
        .createQueryBuilder(User, 'u')
        .innerJoinAndSelect('u.role', 'role')
        .addSelect('u.tokenVersion')
        .where({ id })
        .setLock('pessimistic_write')
        .getOne();
      const version = user?.tokenVersion;
      const count = await m.countBy(User, { role: { name: RoleName.ADMIN }, isActive: true });
      await apply(user, count);
      if (user) {
        if (version !== user.tokenVersion)
          await m.update(PasswordReset, { user: { id }, usedAt: IsNull() }, { usedAt: new Date() });
        await m.save(user);
      }
    });
  },
};
export function lockAccount(m: EntityManager, id: string) {
  return m
    .createQueryBuilder(User, 'u')
    .addSelect(['u.tokenVersion', 'u.password'])
    .where({ id, isActive: true })
    .setLock('pessimistic_write')
    .getOne();
}
