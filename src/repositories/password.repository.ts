import { EntityManager, In } from 'typeorm';
import { source } from '../database/data-source';
import { ProjectPassword as Credential, PasswordAudit } from '../entities/password.entity';
import { User } from '../entities/user.entity';
import { UserProject } from '../entities/user-project.entity';
import { Query, AuditQuery } from '../validators/password.validator';
import { term } from '../utils/pagination';
import { ApiError } from '../utils/api-error';

export type UserSummary = { id: string; name: string; email: string };

export async function resolveUsers(
  m: EntityManager,
  ids: (string | null | undefined)[],
): Promise<Map<string, UserSummary>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, UserSummary>();
  if (!unique.length) return map;
  const rows = await m.find(User, {
    select: { id: true, name: true, email: true },
    where: { id: In(unique) },
    withDeleted: true,
  });
  for (const u of rows) {
    map.set(u.id.toLowerCase(), { id: u.id, name: u.name, email: u.email });
  }
  return map;
}

export function projectUsers(m: EntityManager, projectId: string) {
  return m
    .createQueryBuilder(User, 'u')
    .select(['u.id', 'u.name'])
    .innerJoin('u.role', 'r')
    .innerJoin(UserProject, 'link', 'link.userId=u.id AND link.projectId=:projectId', { projectId })
    .where('u.isActive=:active AND r.isActive=:active AND r.isSystemRole=:system', {
      active: true,
      system: false,
    })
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
  const userMap = await resolveUsers(
    source.manager,
    rows.map((r) => r.createdBy),
  );
  return {
    total,
    data: rows.map(
      ({
        id,
        action,
        createdBy,
        createdAt,
        passwordId,
        changedFields,
        counts,
        categoryId,
        previousHostname,
        newHostname,
      }) => ({
        id,
        action,
        ...(categoryId ? { categoryId, previousHostname, newHostname } : {}),
        performedBy: createdBy,
        performedByUser: createdBy ? (userMap.get(createdBy.toLowerCase()) ?? null) : null,
        performedAt: createdAt,
        passwordId,
        changedFields,
        counts,
      }),
    ),
  };
}
