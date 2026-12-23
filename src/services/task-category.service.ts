import { EntityManager, Not } from 'typeorm';
import type { z } from 'zod';
import { source } from '../database/data-source';
import { sqlServer } from '../database/dialect';
import { TaskCategory, TaskCategoryEvent } from '../entities/task-category.entity';
import { Access } from '../interfaces/access.interface';
import { taskCategoryKey } from '../constants/permissions';
import { term } from '../utils/pagination';
import { ApiError } from '../utils/api-error';
import { categoryKey, list } from '../validators/task-category.validator';
export const duplicate = 'TASK_CATEGORY_ALREADY_EXISTS';
export function options(projectId: string, search?: string) {
  return query(source.manager, projectId, search)
    .select(['c.id', 'c.name'])
    .andWhere({ isActive: true })
    .orderBy('c.name')
    .getMany();
}
function query(m: EntityManager, projectId: string, search?: string) {
  const qb = m.createQueryBuilder(TaskCategory, 'c').where({ projectId });
  if (search)
    qb.andWhere("c.normalizedName LIKE :term ESCAPE '!'", { term: term(categoryKey(search)) });
  return qb;
}
// Count retained actions, including soft-deleted rows. Proposals live in V5 JSON.
function usage(m: EntityManager, projectId: string, search?: string) {
  const proposed = sqlServer
    ? "JSON_VALUE(CAST(r.proposed_changes AS nvarchar(max)),'$.taskCategoryId')"
    : "r.proposed_changes->>'taskCategoryId'";
  return query(m, projectId, search)
    .addSelect(
      '(SELECT COUNT(*) FROM action_tracker_items a WHERE a.project_id=c.project_id AND a.task_category_id=c.id)',
      'actions',
    )
    .addSelect(
      `(SELECT COUNT(*) FROM action_retask_requests r JOIN action_tracker_items a ON a.id=r.action_id WHERE a.project_id=c.project_id AND r.status='PENDING' AND ${proposed}=LOWER(CAST(c.id AS varchar(36))))`,
      'pending',
    );
}
function info(a: Access, c: TaskCategory) {
  const { id, projectId, name, isActive, createdAt, updatedAt, createdBy, updatedBy } = c;
  return {
    id,
    projectId,
    name,
    isActive,
    createdAt,
    updatedAt,
    ...(a.isSuperAdmin ? { createdBy, updatedBy } : {}),
  };
}
function missing(): never {
  throw new ApiError(404, 'Task category not found.', 'TASK_CATEGORY_NOT_FOUND');
}
export async function read(a: Access, projectId: string, q: z.infer<typeof list>, id?: string) {
  const qb = usage(source.manager, projectId, q.search);
  if (id) qb.andWhere({ id });
  if (q.isActive !== undefined) qb.andWhere({ isActive: q.isActive });
  const total = id ? 1 : await qb.getCount();
  const { entities, raw } = await qb
    .orderBy('c.' + q.sortBy, q.sortOrder)
    .addOrderBy('c.id')
    .offset((q.page - 1) * q.limit)
    .limit(q.limit)
    .getRawAndEntities();
  if (id && !entities.length) missing();
  const rows = entities.map((c, i) => {
    const actionCount = Number(raw[i].actions),
      pendingRequestCount = Number(raw[i].pending),
      isInUse = actionCount + pendingRequestCount > 0;
    return {
      ...info(a, c),
      isInUse,
      canDelete: !isInUse && a.permissions.includes(taskCategoryKey + '.delete'),
      ...(a.isSuperAdmin ? { actionCount, pendingRequestCount } : {}),
    };
  });
  return { rows, total };
}
export async function save(
  m: EntityManager,
  a: Access,
  projectId: string,
  id: string | undefined,
  input: { name: string } | { isActive: boolean } | null,
) {
  const actor = a.account.id;
  const c = id
    ? await m.findOneBy(TaskCategory, { projectId, id })
    : m.create(TaskCategory, { projectId, createdBy: actor, isActive: true });
  if (!c) missing();
  const oldName = c.name;
  let event: string;
  if (!input) {
    const counts = await usage(m, projectId).andWhere({ id: c.id }).getRawOne();
    if (!counts || Number(counts.actions) || Number(counts.pending))
      throw new ApiError(
        409,
        'Task category is in use. Deactivate it instead.',
        'TASK_CATEGORY_IN_USE',
      );
    c.deletedAt = new Date();
    c.deletedBy = actor;
    event = 'DELETED';
  } else if ('isActive' in input) {
    if (c.isActive === input.isActive) return info(a, c);
    c.isActive = input.isActive;
    event = c.isActive ? 'ACTIVATED' : 'DEACTIVATED';
  } else {
    if (oldName === input.name) return info(a, c);
    c.name = input.name;
    c.normalizedName = categoryKey(c.name);
    if (
      await m.existsBy(TaskCategory, {
        projectId,
        normalizedName: c.normalizedName,
        ...(id ? { id: Not(id) } : {}),
      })
    )
      throw new ApiError(409, 'This category name already exists in this project.', duplicate);
    event = id ? 'UPDATED' : 'CREATED';
  }
  if (id) c.updatedBy = actor;
  await m.save(c);
  await m.insert(TaskCategoryEvent, {
    projectId,
    companyId: a.projects.find((p) => p.id === projectId)!.companyId,
    categoryId: c.id,
    createdBy: actor,
    eventType: 'TASK_CATEGORY_' + event,
    oldName,
    newName: input ? c.name : undefined,
  });
  return input ? info(a, c) : { id };
}
