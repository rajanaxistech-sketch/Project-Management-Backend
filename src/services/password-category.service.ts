import { EntityManager } from 'typeorm';
import {
  PasswordCategory as Category,
  ProjectPassword,
  PasswordAudit,
} from '../entities/password.entity';
import { source } from '../database/data-source';
import { Access, Policy } from '../interfaces/access.interface';
import { CategoryQuery, validatePasswordCategoryLink } from '../validators/password.validator';
import { lockActiveProjects } from './project.service';
import { adminWrite } from './access.service';
import { actions } from './project-usage.service';
import { ApiError } from '../utils/api-error';
import { term } from '../utils/pagination';
import { resolveUsers } from '../repositories/password.repository';

export function requireLink(c: Category) {
  if (!c.link || !validatePasswordCategoryLink(c.link))
    throw new ApiError(
      422,
      'Configure a valid login link first.',
      'PASSWORD_CATEGORY_LINK_NOT_CONFIGURED',
    );
}

export const menu = 'settings.password_categories.';
export async function getPasswordCategoryUsage(m: EntityManager, projectId: string, ids: string[]) {
  const counts = new Map(ids.map((id) => [id, 0]));
  if (!ids.length) return counts;
  const rows = await m
    .createQueryBuilder(ProjectPassword, 'p')
    .withDeleted()
    .select('p.categoryId', 'id')
    .addSelect('COUNT(*)', 'total')
    .where('p.categoryId IN (:...ids)', { ids })
    .addSelect('p.projectId', 'project')
    .groupBy('p.categoryId')
    .addGroupBy('p.projectId')
    .getRawMany<{ project: string; id: string; total: string | number }>();
  for (const row of rows) {
    if (row.project.toLowerCase() !== projectId) {
      console.error('Password category integrity violation', row.id);
      throw new ApiError(409, 'Category dependency conflict.', 'PASSWORD_CATEGORY_IN_USE');
    }
    const n = Number(row.total);
    if (!Number.isSafeInteger(n) || n < 1 || !counts.has(row.id.toLowerCase()))
      throw new ApiError(503, 'Cannot verify dependencies.', 'CREDENTIAL_OPERATION_FAILED');
    counts.set(row.id.toLowerCase(), n);
  }
  return counts;
}
function flags(a: Access, c: Category, count: number) {
  const allowed = (key: string) => a.permissions.includes(menu + key);
  const base = actions(count > 0, c.isActive);
  return {
    ...base,
    canEdit: allowed('edit'),
    canDelete: base.canDelete && allowed('delete'),
    canDeactivate: base.canDeactivate && allowed('change_status'),
    canChangeStatus: base.canChangeStatus && (c.isActive || !!c.link) && allowed('change_status'),
    ...(a.isSuperAdmin ? { totalDependencies: count, usageCount: count } : {}),
  };
}
function info(c: Category) {
  const { id, name, isActive, createdBy, updatedBy, createdAt, updatedAt } = c;
  return {
    projectId: c.projectId,
    link: c.link ?? null,
    requiresLinkSetup: !c.link,
    id,
    name,
    isActive,
    createdBy,
    updatedBy,
    createdAt,
    updatedAt,
  };
}
export async function findCategory(m: EntityManager, projectId: string, id: string, lock = false) {
  const c = await m.findOne(Category, {
    where: { projectId, id },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!c) throw new ApiError(404, 'Password category not found.', 'PASSWORD_CATEGORY_NOT_FOUND');
  return c;
}
export async function details(a: Access, projectId: string, id: string, usage = false) {
  const c = await findCategory(source.manager, projectId, id);
  const counts = await getPasswordCategoryUsage(source.manager, projectId, [id]);
  if (usage) {
    return {
      projectId,
      categoryId: id,
      categoryName: c.name,
      ...flags(a, c, counts.get(id)!),
    };
  }
  const userMap = await resolveUsers(source.manager, [c.createdBy, c.updatedBy]);
  return {
    ...info(c),
    createdByUser: c.createdBy ? (userMap.get(c.createdBy.toLowerCase()) ?? null) : null,
    updatedByUser: c.updatedBy ? (userMap.get(c.updatedBy.toLowerCase()) ?? null) : null,
    ...flags(a, c, counts.get(id)!),
  };
}
function query(projectId: string, search?: string) {
  const b = source.manager.createQueryBuilder(Category, 'c').where({ projectId });
  if (search)
    b.andWhere("(LOWER(c.name) LIKE :search ESCAPE '!' OR LOWER(c.link) LIKE :search ESCAPE '!')", {
      search: term(search),
    });
  return b;
}
export function dropdown(projectId: string, search?: string) {
  return query(projectId, search)
    .select(['c.id', 'c.name', 'c.link'])
    .andWhere('c.link IS NOT NULL')
    .andWhere({ isActive: true })
    .orderBy('c.name')
    .getMany();
}
export async function list(a: Access, projectId: string, q: CategoryQuery) {
  const b = query(projectId, q.search);
  if (q.requiresLinkSetup !== undefined)
    b.andWhere(q.requiresLinkSetup ? 'c.link IS NULL' : 'c.link IS NOT NULL');
  if (q.isInUse !== undefined)
    b.andWhere(
      (q.isInUse ? '' : 'NOT ') +
        'EXISTS (SELECT 1 FROM project_passwords dep WHERE dep.category_id=c.id AND dep.project_id=c.project_id)',
    );
  if (q.isActive !== undefined) b.andWhere({ isActive: q.isActive });
  const [rows, total] = await b
    .orderBy('c.' + q.sortBy, q.sortOrder)
    .addOrderBy('c.id')
    .skip((q.page - 1) * q.limit)
    .take(q.limit)
    .getManyAndCount();
  const counts = await getPasswordCategoryUsage(
    source.manager,
    projectId,
    rows.map((c) => c.id),
  );
  return { data: rows.map((c) => ({ ...info(c), ...flags(a, c, counts.get(c.id)!) })), total };
}
export function write(
  a: Access,
  policy: Policy,
  projectId: string,
  id: string | undefined,
  input: { name?: string; link?: string } | { isActive: boolean } | null,
) {
  return adminWrite(a.account, policy, async (m, current) => {
    if (!current.isSuperAdmin && !current.projects.some((p) => p.id === projectId))
      throw new ApiError(403, 'Project access denied.', 'PROJECT_ACCESS_DENIED');
    await lockActiveProjects(m, [projectId]);
    const c = id
      ? await findCategory(m, projectId, id, true)
      : m.create(Category, { projectId, createdBy: a.account.id, isActive: true });
    if (id) c.updatedBy = a.account.id;
    if (!input || ('isActive' in input && !input.isActive)) {
      const count = (await getPasswordCategoryUsage(m, projectId, [c.id])).get(c.id)!;
      if (count)
        throw new ApiError(
          409,
          'This password category is currently in use.',
          'PASSWORD_CATEGORY_IN_USE',
          flags(current, c, count),
        );
    }
    const oldLink = c.link;
    if (!input) {
      c.deletedAt = new Date();
      c.deletedBy = a.account.id;
    } else if ('isActive' in input) {
      if (input.isActive) requireLink(c);
      c.isActive = input.isActive;
    } else {
      if (input.name) c.name = input.name;
      if (input.link) c.link = input.link;
    }
    await m.save(c);
    const changed = oldLink !== c.link;
    if (id && input && !('isActive' in input) && !changed && !input.name) return info(c);
    const event = !id
      ? 'CREATED'
      : !input
        ? 'DELETED'
        : 'isActive' in input
          ? input.isActive
            ? 'ACTIVATED'
            : 'DEACTIVATED'
          : changed
            ? 'LINK_CHANGED'
            : 'RENAMED';
    await m.insert(PasswordAudit, {
      projectId,
      previousHostname: changed && oldLink ? new URL(oldLink).hostname : undefined,
      newHostname: changed && c.link ? new URL(c.link).hostname : undefined,
      categoryId: c.id,
      createdBy: a.account.id,
      action: 'CATEGORY_' + event,
      changedFields: input ? Object.keys(input) : ['deletedAt'],
    });
    return input ? info(c) : { id };
  });
}
