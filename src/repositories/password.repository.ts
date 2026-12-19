import { EntityManager, In } from 'typeorm';
import { source } from '../database/data-source';
import { ProjectPassword as Credential, PasswordAudit } from '../entities/password.entity';
import { User } from '../entities/user.entity';
import { Project } from '../entities/project.entity';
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
    .innerJoin(Project, 'proj', 'proj.id=:projectId', { projectId })
    .where(
      "u.isActive=:active AND r.isActive=:active AND proj.isActive=:active AND ((r.isSystemRole=:active AND r.systemKey='super_admin') OR ((r.seedKey IS NULL OR r.seedKey <>'client' OR u.companyId=proj.companyId) AND ((r.seedKey='client' AND u.restrictProjects=:off) OR EXISTS(SELECT 1 FROM user_projects up WHERE up.user_id=u.id AND up.project_id=proj.id))))",
      { active: true, off: false },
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
export function credentials(projectId: string, q: Query, userId?: string) {
  const b = source.manager
    .createQueryBuilder(Credential, 'p')
    .innerJoinAndSelect('p.category', 'c')
    .where({ projectId });
  if (userId)
    b.andWhere(
      'EXISTS (SELECT 1 FROM password_access_grants g WHERE g.password_id=p.id AND g.user_id=:userId AND g.revoked_at IS NULL)',
      { userId },
    );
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
export async function auditPage(projectId: string, q: AuditQuery, userId?: string) {
  const b = source.manager.createQueryBuilder(PasswordAudit, 'a').where({ projectId });
  if (userId)
    b.andWhere(
      'EXISTS (SELECT 1 FROM password_access_grants g WHERE g.password_id=a.passwordId AND g.user_id=:userId AND g.revoked_at IS NULL)',
      { userId },
    );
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
        performedByUser:
          !userId && createdBy ? (userMap.get(createdBy.toLowerCase()) ?? null) : null,
        performedAt: createdAt,
        passwordId,
        changedFields: changedFields.filter((k) => k !== 'forwardedTo'),
        counts: counts
          ? Object.fromEntries(Object.entries(counts).filter(([k]) => k !== 'forwardedTo'))
          : undefined,
      }),
    ),
  };
}
