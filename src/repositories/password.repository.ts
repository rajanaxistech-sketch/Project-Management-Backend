import { EntityManager } from 'typeorm';
import { source } from '../database/data-source';
import { ProjectPassword as Credential, PasswordAudit } from '../entities/password.entity';
import { User } from '../entities/user.entity';
import { UserProject } from '../entities/user-project.entity';
import { SYSTEM } from '../constants/permissions';
import { Query, AuditQuery } from '../validators/password.validator';
import { term } from '../utils/pagination';
import { ApiError } from '../utils/api-error';

export function projectUsers(m: EntityManager, projectId: string) {
  return m
    .createQueryBuilder(User, 'u')
    .select(['u.id', 'u.name'])
    .innerJoin('u.role', 'r')
    .leftJoin(UserProject, 'link', 'link.userId=u.id AND link.projectId=:projectId', { projectId })
    .where(
      'u.isActive=:active AND r.isActive=:active AND (link.userId IS NOT NULL OR (r.isSystemRole=:active AND r.systemKey=:system))',
      { active: true, system: SYSTEM },
    )
    .orderBy('u.name');
}
export async function credential(
  m: EntityManager,
  projectId: string,
  id: string,
  mode: 'read' | 'history' | 'write' | 'reveal',
) {
  const b = m.createQueryBuilder(Credential, 'p').where({ projectId, id });
  if (mode === 'history') b.withDeleted();
  if (mode === 'read') b.innerJoinAndSelect('p.category', 'c');
  if (mode === 'write' || mode === 'reveal') b.setLock('pessimistic_write');
  if (mode === 'reveal')
    b.select([
      'p.id',
      'p.projectId',
      'p.isActive',
      'p.encryptedPassword',
      'p.passwordIv',
      'p.passwordAuthTag',
      'p.keyVersion',
    ]);
  const row = await b.getOne();
  if (!row) throw new ApiError(404, 'Credential not found.', 'PASSWORD_NOT_FOUND');
  return row;
}
export function credentials(projectId: string, q: Query) {
  const b = source.manager
    .createQueryBuilder(Credential, 'p')
    .innerJoinAndSelect('p.category', 'c')
    .where({ projectId });
  if (q.search)
    b.andWhere(
      "(LOWER(p.username) LIKE :search ESCAPE '!' OR LOWER(c.name) LIKE :search ESCAPE '!')",
      { search: term(q.search) },
    );
  for (const key of ['categoryId', 'isActive', 'twoFactorStatus', 'accessAs'] as const)
    if (q[key] !== undefined) b.andWhere({ [key]: q[key] });
  return b
    .orderBy(q.sortBy === 'category' ? 'c.name' : 'p.' + q.sortBy, q.sortOrder)
    .addOrderBy('p.id')
    .skip((q.page - 1) * q.limit)
    .take(q.limit)
    .getManyAndCount();
}
export async function auditPage(projectId: string, q: AuditQuery) {
  const b = source.manager.createQueryBuilder(PasswordAudit, 'a').where({ projectId });
  if (q.passwordId) b.andWhere({ passwordId: q.passwordId });
  if (q.action) b.andWhere({ action: q.action });
  if (q.performedBy) b.andWhere({ createdBy: q.performedBy });
  if (q.from) b.andWhere('a.createdAt>=:from', { from: q.from });
  if (q.to) b.andWhere('a.createdAt<=:to', { to: q.to });
  const [rows, total] = await b
    .orderBy('a.createdAt', q.sortOrder)
    .addOrderBy('a.id')
    .skip((q.page - 1) * q.limit)
    .take(q.limit)
    .getManyAndCount();
  return {
    total,
    data: rows.map(({ id, action, createdBy, createdAt, passwordId, changedFields, counts }) => ({
      id,
      action,
      performedBy: createdBy,
      performedAt: createdAt,
      passwordId,
      changedFields,
      counts,
    })),
  };
}
