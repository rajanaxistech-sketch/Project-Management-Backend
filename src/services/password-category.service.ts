import { EntityManager } from 'typeorm';
import {
  PasswordCategory as Category,
  ProjectPassword,
  PasswordAudit,
} from '../entities/password.entity';
import { source } from '../database/data-source';
import { Access, Policy } from '../interfaces/access.interface';
import { ProjectQuery } from '../validators/project.validator';
import { adminWrite } from './access.service';
import { actions } from './project-usage.service';
import { ApiError } from '../utils/api-error';
import { term } from '../utils/pagination';
import { resolveUsers } from '../repositories/password.repository';

export const menu = 'settings.password_categories.';
export async function getPasswordCategoryUsage(m: EntityManager, ids: string[]) {
  const counts = new Map(ids.map((id) => [id, 0]));
  if (!ids.length) return counts;
  const rows = await m
    .createQueryBuilder(ProjectPassword, 'p')
    .withDeleted()
    .select('p.categoryId', 'id')
    .addSelect('COUNT(*)', 'total')
    .where('p.categoryId IN (:...ids)', { ids })
    .groupBy('p.categoryId')
    .getRawMany<{ id: string; total: string | number }>();
  for (const row of rows) {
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
    canChangeStatus: base.canChangeStatus && allowed('change_status'),
    ...(a.isSuperAdmin ? { totalDependencies: count } : {}),
  };
}
function info(c: Category) {
  const { id, name, isActive, createdBy, updatedBy, createdAt, updatedAt } = c;
  return { id, name, isActive, createdBy, updatedBy, createdAt, updatedAt };
}
export async function findCategory(m: EntityManager, id: string, lock = false) {
  const c = await m.findOne(Category, {
    where: { id },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!c) throw new ApiError(404, 'Password category not found.', 'PASSWORD_CATEGORY_NOT_FOUND');
  return c;
}
export async function details(a: Access, id: string, usage = false) {
  const c = await findCategory(source.manager, id);
  const counts = await getPasswordCategoryUsage(source.manager, [id]);
  if (usage) {
    return {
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
function query(search?: string) {
  const b = source.manager.createQueryBuilder(Category, 'c');
  if (search) b.andWhere("LOWER(c.name) LIKE :search ESCAPE '!'", { search: term(search) });
  return b;
}
export function dropdown(search?: string) {
  return query(search)
    .select(['c.id', 'c.name'])
    .andWhere({ isActive: true })
    .orderBy('c.name')
    .getMany();
}
export async function list(a: Access, q: ProjectQuery) {
  const b = query(q.search);
  if (q.isActive !== undefined) b.andWhere({ isActive: q.isActive });
  const [rows, total] = await b
    .orderBy('c.' + q.sortBy, q.sortOrder)
    .addOrderBy('c.id')
    .skip((q.page - 1) * q.limit)
    .take(q.limit)
    .getManyAndCount();
  const counts = await getPasswordCategoryUsage(
    source.manager,
    rows.map((c) => c.id),
  );
  return { data: rows.map((c) => ({ ...info(c), ...flags(a, c, counts.get(c.id)!) })), total };
}
export function write(
  a: Access,
  policy: Policy,
  id: string | undefined,
  input: { name: string } | { isActive: boolean } | null,
) {
  return adminWrite(a.account, policy, async (m, current) => {
    const c = id
      ? await findCategory(m, id, true)
      : m.create(Category, { createdBy: a.account.id, isActive: true });
    if (id) c.updatedBy = a.account.id;
    if (!input || ('isActive' in input && !input.isActive)) {
      const count = (await getPasswordCategoryUsage(m, [c.id])).get(c.id)!;
      if (count)
        throw new ApiError(
          409,
          'This password category is currently in use.',
          'PASSWORD_CATEGORY_IN_USE',
          flags(current, c, count),
        );
    }
    if (!input) {
      c.deletedAt = new Date();
      c.deletedBy = a.account.id;
    } else if ('name' in input) c.name = input.name;
    else c.isActive = input.isActive;
    await m.save(c);
    const event = !id
      ? 'CREATED'
      : !input
        ? 'DELETED'
        : 'name' in input
          ? 'RENAMED'
          : input.isActive
            ? 'ACTIVATED'
            : 'DEACTIVATED';
    await m.insert(PasswordAudit, {
      categoryId: c.id,
      createdBy: a.account.id,
      action: 'CATEGORY_' + event,
      changedFields: input ? Object.keys(input) : ['deletedAt'],
    });
    return input ? info(c) : { id };
  });
}
