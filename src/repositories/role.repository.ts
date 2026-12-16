import { source } from '../database/data-source';
import { Role } from '../entities/role.entity';
import { User } from '../entities/user.entity';
import { RoleQuery } from '../validators/role.validator';
import { pageSize, paginate, term } from '../utils/pagination';
import { roleInfo } from '../utils/profile';
import { ApiError } from '../utils/api-error';
import { EntityManager } from 'typeorm';
export async function findRole(id: string, m = source.manager) {
  const role = await m.findOneBy(Role, { id });
  if (!role) throw new ApiError(404, 'Role not found');
  return role;
}
export async function describe(role: Role, m: EntityManager) {
  return { ...roleInfo(role), userCount: await m.countBy(User, { role: { id: role.id } }) };
}
export async function listRoles(q: RoleQuery) {
  const limit = await pageSize(q.limit);
  const query = source.createQueryBuilder(Role, 'r');
  if (q.search)
    query.andWhere(
      "(LOWER(r.name) LIKE :term ESCAPE '!' OR LOWER(r.description) LIKE :term ESCAPE '!')",
      { term: term(q.search) },
    );
  if (q.isActive !== undefined) query.andWhere('r.isActive=:active', { active: q.isActive });
  const total = await query.getCount();
  const { raw, entities } = await query
    .addSelect((sub) => sub.select('COUNT(*)').from(User, 'u').where('u.role_id=r.id'), 'assigned')
    .orderBy(q.sortBy === 'userCount' ? 'assigned' : 'r.' + q.sortBy, q.sortOrder)
    .addOrderBy('r.id', 'ASC')
    .offset((q.page - 1) * limit)
    .limit(limit)
    .getRawAndEntities();
  return {
    data: entities.map((r, i) => ({ ...roleInfo(r), userCount: Number(raw[i].assigned) })),
    pagination: paginate(q.page, limit, total),
  };
}
