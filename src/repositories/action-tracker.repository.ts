import { EntityManager, In } from 'typeorm';
import { source } from '../database/data-source';
import { sqlServer } from '../database/dialect';
import {
  ActionTrackerItem as Item,
  ActionTrackerUpdate as Update,
  ActionTrackerSetting as Setting,
} from '../entities/action-tracker.entity';
import { TaskCategory } from '../entities/task-category.entity';
import { User } from '../entities/user.entity';
import { Project } from '../entities/project.entity';
import { UserProject } from '../entities/user-project.entity';
import { Access } from '../interfaces/access.interface';
import { ActionRetaskRequest as Retask, ActionActivity } from '../entities/action-tracker.entity';
import { actionTrackerKey, SYSTEM } from '../constants/permissions';
import {
  priorities,
  statuses,
  flags,
  reviews,
  visibility,
  Status,
} from '../constants/action-tracker';
import { ApiError } from '../utils/api-error';
import { term } from '../utils/pagination';
import {
  conditions,
  open,
  boundaries,
  calculateActionFlag,
  today,
} from '../utils/action-tracker-flag';
import { Query } from '../validators/action-tracker.validator';
export type ProjectInfo = { id: string; name: string };
const staff = ['developer', 'graphic_designer', 'project_manager', 'member'];
export function context(project: ProjectInfo, a: Access) {
  const admin = a.isSuperAdmin,
    roleName = a.account.role.name.trim().toLowerCase(),
    client = !admin && (a.account.role.seedKey === 'client' || roleName === 'client'),
    projectManager =
      !admin && (a.account.role.seedKey === 'project_manager' || roleName === 'project manager'),
    manager = admin || projectManager;
  const has = (key: string) => a.permissions.includes(actionTrackerKey + '.' + key);
  if (!manager && !client && !(staff.includes(a.account.role.seedKey ?? '') || has('work')))
    throw new ApiError(403, 'Tracker role not configured.', 'ACTION_ACCESS_DENIED');
  return { project, user: a.account.id, day: today(), admin, client, manager, has };
}
export type Context = ReturnType<typeof context>;
export function owners(m: EntityManager, projectId: string, search?: string) {
  const qb = m
    .createQueryBuilder(User, 'u')
    .innerJoin('u.role', 'r')
    .innerJoin(Project, 'p', 'p.id=:projectId AND p.isActive=:active', { projectId, active: true })
    .leftJoin(UserProject, 'link', 'link.userId=u.id AND link.projectId=p.id')
    .select(['u.id', 'u.name', 'u.firstName', 'u.lastName', 'u.email', 'r.id', 'r.name'])
    .where(
      `u.isActive=:active AND r.isActive=:active AND (
        (r.isSystemRole=:on AND r.systemKey=:superAdmin)
        OR (r.isSystemRole=:off AND r.seedKey=:clientRole AND u.companyId=p.companyId AND (u.restrictProjects=:off OR link.userId IS NOT NULL))
        OR (r.isSystemRole=:off AND link.userId IS NOT NULL AND (r.seedKey IN (:...staff) OR (r.seedKey IS NULL AND EXISTS (SELECT 1 FROM role_permissions rp JOIN permissions perm ON perm.id=rp.permission_id WHERE rp.role_id=r.id AND perm."key"=:work AND perm.is_active=:active))))
      )`,
      {
        active: true,
        on: true,
        off: false,
        superAdmin: SYSTEM,
        clientRole: 'client',
        staff,
        work: actionTrackerKey + '.work',
      },
    );
  if (search) qb.andWhere("LOWER(u.name) LIKE :term ESCAPE '!'", { term: term(search) });
  return qb.orderBy('u.name').getMany();
}
export const previouslyAssigned = (a: Item) =>
  !!(a.legacyAssigned || a.firstAssignedAt || a.ownerId);
export function permissions(c: Context, a: Item, pending: boolean) {
  const isOwn = a.createdBy === c.user || a.ownerId === c.user,
    working = a.status !== Status.COMPLETED && a.status !== Status.CANCELLED;
  return {
    canEdit:
      c.manager ||
      (a.createdBy === c.user && (!c.client || !previouslyAssigned(a)) && c.has('edit')),
    canDelete: c.manager || (a.createdBy === c.user && !previouslyAssigned(a) && c.has('delete')),
    canAssign: c.manager,
    canRequestRetask:
      c.client &&
      previouslyAssigned(a) &&
      a.status !== Status.CANCELLED &&
      !pending &&
      c.has('edit'),
    canApproveRetask: c.admin && pending,
    canUpdateStatus:
      working &&
      !c.client &&
      (c.manager ||
        (isOwn && (!!a.estimatedMinutes || !!a.estimatedHours || !a.ownerId) && c.has('change_status'))),
    canAddNotes: (c.manager || isOwn) && c.has('edit'),
    canViewEstimatedHours: true,
  };
}
export async function settings(m: EntityManager, p: ProjectInfo) {
  const row = await m
    .createQueryBuilder(Setting, 's')
    .withDeleted()
    .innerJoin('s.trackerOwner', 'u')
    .addSelect(['u.id', 'u.name'])
    .where({ projectId: p.id })
    .getOne();
  return {
    projectId: p.id,
    trackerName: row?.trackerName ?? p.name + ' Action Tracker',
    trackerOwner: row?.trackerOwner ?? null,
  };
}
export function scope(c: Context) {
  return c.manager
    ? '1=1'
    : c.client
      ? 'a.createdBy=:actor'
      : '(a.createdBy=:actor OR a.ownerId=:actor)';
}
export async function records(m: EntityManager, c: Context, ids: string[]) {
  const rows = await m
    .createQueryBuilder(Item, 'a')
    .where({ projectId: c.project.id, id: In(ids) })
    .andWhere(scope(c), { actor: c.user })
    .setLock('pessimistic_write')
    .getMany();
  if (rows.length !== ids.length) throw new ApiError(404, 'Action not found.', 'ACTION_NOT_FOUND');
  return rows;
}
const visible = (c: Context) => (c.client ? " AND h.visibility='CLIENT_VISIBLE' " : ' ');
const rank =
  'CASE a.priority ' +
  priorities
    .map(({ value }, i) => "WHEN '" + value + "' THEN " + (priorities.length - i))
    .join(' ') +
  ' END';
function filtered(m: EntityManager, c: Context, q: Partial<Query>) {
  const { project, user, day } = c;
  // A single indexed lookup per action keeps the join one-to-one for pagination.
  const latest =
    '(SELECT ' +
    (sqlServer ? 'TOP 1 ' : '') +
    'h.id FROM action_tracker_updates h WHERE h.action_id = a.id' +
    visible(c) +
    'ORDER BY h.created_at DESC, h.id DESC' +
    (sqlServer ? '' : ' LIMIT 1') +
    ')';
  const qb = m
    .createQueryBuilder(Item, 'a')
    .withDeleted()
    .leftJoin('a.taskCategory', 'category')
    .leftJoin('a.owner', 'u')
    .innerJoin('a.creator', 'creator')
    .leftJoin(Retask, 'pending', "pending.actionId=a.id AND pending.status='PENDING'")
    .leftJoin(Update, 'n', 'n.id = ' + latest)
    .where('a.projectId = :projectId AND a.deletedAt IS NULL')
    .andWhere(scope(c))
    .setParameters({
      projectId: project.id,
      projectName: project.name,
      actor: user,
      ...boundaries(day),
    });
  for (const key of ['priority', 'source', 'status', 'createdBy'] as const)
    if (q[key]) qb.andWhere({ [key]: q[key] });
  if (q.taskCategoryId)
    qb.andWhere('a.taskCategoryId=:categoryId', { categoryId: q.taskCategoryId });
  if (q.uncategorized) qb.andWhere('a.taskCategoryId IS NULL');
  if (q.assignedToMe) qb.andWhere('a.ownerId = :actor');
  if (q.flag) qb.andWhere(conditions[q.flag]);
  if (q.assignedTo) qb.andWhere('a.ownerId=:assigned', { assigned: q.assignedTo });
  if (q.createdByMe) qb.andWhere('a.createdBy=:actor');
  if (q.isAssigned !== undefined)
    qb.andWhere('a.ownerId IS ' + (q.isAssigned ? 'NOT ' : '') + 'NULL');
  if (q.hasPendingRetask !== undefined) {
    if (!c.client && !c.admin) throw new ApiError(403, 'Approval access restricted.');
    qb.andWhere('pending.id IS ' + (q.hasPendingRetask ? 'NOT ' : '') + 'NULL');
  }
  for (const [key, field] of [
    ['dueFrom', 'dueDate'],
    ['dueTo', 'dueDate'],
    ['raisedFrom', 'dateRaised'],
    ['raisedTo', 'dateRaised'],
  ] as const)
    if (q[key])
      qb.andWhere('a.' + field + (key.endsWith('From') ? ' >= :' : ' <= :') + key, {
        [key]: q[key],
      });
  if (q.search)
    qb.andWhere(
      '(' +
        ['a.referenceNo', 'a.action', 'creator.name', 'u.name', 'a.whyItMatters']
          .map((k) => 'LOWER(' + k + ") LIKE :term ESCAPE '!'")
          .join(' OR ') +
        ' OR EXISTS (SELECT 1 FROM action_tracker_updates h WHERE h.action_id=a.id' +
        visible(c) +
        "AND LOWER(h.notes) LIKE :term ESCAPE '!'))",
      { term: term(q.search) },
    );
  return qb;
}
export async function items(
  m: EntityManager,
  ctx: Context,
  q: Partial<Query>,
  id?: string,
  exporting = false,
) {
  const qb = filtered(m, ctx, q)
    .addSelect([
      'category.id',
      'category.name',
      'category.isActive',
      'u.id',
      'u.name',
      'creator.id',
      'creator.name',
      ...(exporting ? ['u.email'] : []),
    ])
    .addSelect('pending.id', 'pending_id')
    .addSelect('n.notes', 'latest');
  if (id)
    qb.andWhere('a.id = :id', { id }).addSelect(
      '(SELECT COUNT(*) FROM action_tracker_updates h WHERE h.action_id = a.id' +
        visible(ctx) +
        ')',
      'updates',
    );
  const total = id || exporting ? 0 : await qb.getCount();
  qb.orderBy(
    q.sortBy === 'priority' ? rank : 'a.' + (q.sortBy ?? 'createdAt'),
    q.sortOrder ?? 'DESC',
  );
  qb.addOrderBy('a.id')
    .offset(id || exporting ? 0 : ((q.page ?? 1) - 1) * (q.limit ?? 10))
    .limit(exporting ? 1001 : id ? 1 : (q.limit ?? 10));
  const { entities, raw } = await qb.getRawAndEntities();
  if (id && !entities.length) throw new ApiError(404, 'Action not found.', 'ACTION_NOT_FOUND');
  const rows = entities.map((a, i) => {
    const pending = !!raw[i].pending_id;
    return {
      ...a,
      owner: undefined,
      ownerId: undefined,
      person: undefined,
      businessUnit: undefined,
      creator: undefined,
      createdBy: a.creator,
      assignedTo: a.owner,
      isAssigned: !!a.ownerId,
      estimatedMinutes:
        a.estimatedMinutes ?? (a.estimatedHours != null ? Math.round(a.estimatedHours * 60) : null),
      requiresEstimation: !!a.ownerId && !a.estimatedMinutes && !a.estimatedHours,
      ...(ctx.admin || ctx.client
        ? { hasPendingRetask: pending, pendingRequestId: raw[i].pending_id }
        : {}),
      permissions: permissions(ctx, a, pending),
      latestUpdate: raw[i].latest as string | null,
      ...calculateActionFlag(a, ctx.day),
      ...(id ? { project: ctx.project, updateCount: Number(raw[i].updates) } : {}),
    };
  });
  return { rows, total };
}
export async function details(m: EntityManager, c: Context, id: string) {
  return (await items(m, c, {}, id)).rows[0];
}
export async function summary(c: Context, q: Query) {
  const qb = filtered(source.manager, c, q).select('COUNT(*)', 'totalActions');
  const counts = {
    assigned: 'a.ownerId IS NOT NULL',
    unassigned: 'a.ownerId IS NULL',
    notStarted: "a.status='NOT_STARTED'",
    inProgress: "a.status='IN_PROGRESS'",
    onHold: "a.status='ON_HOLD'",
    ...(c.admin || c.client ? { pendingRetaskRequests: 'pending.id IS NOT NULL' } : {}),
    openActions: open,
    completed: conditions.COMPLETED,
    cancelled: conditions.CANCELLED,
    overdue: conditions.OVERDUE,
    dueToday: conditions.DUE_TODAY,
    dueSoon: conditions.DUE_SOON,
    waitingOnThem: "a.status='WAITING_ON_THEM'",
    waitingOnUs: "a.status='WAITING_ON_US'",
    assignedToMe: 'a.ownerId = :actor',
    ...Object.fromEntries(
      priorities.map(({ value }) => [value.toLowerCase(), "a.priority='" + value + "'"]),
    ),
  };
  for (const [key, test] of Object.entries(counts))
    qb.addSelect('SUM(CASE WHEN ' + test + ' THEN 1 ELSE 0 END)', key);
  qb.addSelect('SUM(a.estimatedHours)', 'totalEstimatedHours')
    .addSelect('SUM(CASE WHEN ' + open + ' THEN a.estimatedHours ELSE 0 END)', 'openEstimatedHours')
    .addSelect(
      "SUM(CASE WHEN a.status='COMPLETED' THEN a.estimatedHours ELSE 0 END)",
      'completedEstimatedHours',
    )
    .addSelect(
      'SUM(COALESCE(a.estimatedMinutes, ROUND(a.estimatedHours * 60, 0)))',
      'totalEstimatedMinutes',
    )
    .addSelect(
      'SUM(CASE WHEN ' +
        open +
        ' THEN COALESCE(a.estimatedMinutes, ROUND(a.estimatedHours * 60, 0)) ELSE 0 END)',
      'openEstimatedMinutes',
    )
    .addSelect(
      "SUM(CASE WHEN a.status='COMPLETED' THEN COALESCE(a.estimatedMinutes, ROUND(a.estimatedHours * 60, 0)) ELSE 0 END)",
      'completedEstimatedMinutes',
    );
  const row = (await qb.getRawOne()) as Record<string, string | number>;
  const { critical, high, medium, low, ...out } = Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, Number(v)]),
  );
  const groups = await filtered(source.manager, c, q)
    .select('a.taskCategoryId', 'id')
    .addSelect('category.name', 'name')
    .addSelect('COUNT(*)', 'total')
    .addSelect('COUNT(CASE WHEN ' + open + ' THEN 1 END)', 'pending')
    .addSelect('COUNT(CASE WHEN ' + conditions.COMPLETED + ' THEN 1 END)', 'completed')
    .addSelect('COUNT(CASE WHEN ' + conditions.OVERDUE + ' THEN 1 END)', 'overdue')
    .groupBy('a.taskCategoryId')
    .addGroupBy('category.name')
    .orderBy('category.name')
    .getRawMany();
  const categorySummary = groups.map((g) => ({
    taskCategoryId: g.id,
    categoryName: g.name ?? 'Uncategorized',
    totalActions: Number(g.total),
    pendingActions: Number(g.pending),
    completedActions: Number(g.completed),
    overdueActions: Number(g.overdue),
  }));
  return { ...out, categorySummary, priorities: { critical, high, medium, low } };
}
export async function history(c: Context, id: string, q: Pick<Query, 'page' | 'limit'>) {
  const m = source.manager;
  await details(m, c, id);
  const qb = m
    .createQueryBuilder(Update, 'n')
    .withDeleted()
    .innerJoin('n.item', 'a')
    .innerJoin('n.creator', 'u')
    .addSelect(['u.id', 'u.name'])
    .where('a.projectId = :projectId AND a.id = :id AND a.deletedAt IS NULL', {
      projectId: c.project.id,
      id,
    });
  if (c.client) qb.andWhere("n.visibility='CLIENT_VISIBLE'");
  const total = await qb.getCount();
  const rows = await qb
    .orderBy('n.createdAt', 'DESC')
    .addOrderBy('n.id', 'DESC')
    .offset((q.page - 1) * q.limit)
    .limit(q.limit)
    .getMany();
  return {
    total,
    rows: rows.map(({ id, notes, creator, createdAt, visibility }) => ({
      visibility,
      id,
      notes,
      createdBy: creator,
      createdAt,
    })),
  };
}

export function dropdowns(c: Context) {
  return {
    priorities,
    statuses,
    flags,
    retaskStatuses: reviews,
    visibility: c.client ? [] : visibility,
    permittedStatuses: c.manager
      ? statuses
      : !c.has('change_status')
        ? []
        : statuses.filter(
            (s) => ![Status.CANCELLED, Status.NOT_STARTED].includes(s.value as Status),
          ),
  };
}
export async function timeline(c: Context, id: string, q: Query) {
  await details(source.manager, c, id);
  const qb = source
    .createQueryBuilder(ActionActivity, 'e')
    .innerJoin('e.item', 'a')
    .where({ projectId: c.project.id, actionId: id });
  if (c.client) qb.andWhere("(e.eventType <> 'UPDATE_ADDED' OR e.noteVisibility='CLIENT_VISIBLE')");
  if (!c.admin && !c.client) qb.andWhere("e.eventType NOT LIKE 'RETASK%'");
  const [events, total] = await qb
    .orderBy('e.createdAt', 'DESC')
    .addOrderBy('e.id', 'DESC')
    .offset((q.page - 1) * q.limit)
    .limit(q.limit)
    .getManyAndCount();
  return {
    total,
    rows: events.map(({ createdBy, ...e }) =>
      c.client
        ? { id: e.id, eventType: e.eventType, createdAt: e.createdAt }
        : { ...e, performedBy: createdBy },
    ),
  };
}
export async function categoryMap(
  m: EntityManager,
  projectId: string,
  ids: string[],
  withDeleted = false,
) {
  const rows = ids.length
    ? await m.find(TaskCategory, {
        where: { projectId, id: In(ids) },
        select: { id: true, name: true, isActive: true },
        withDeleted,
      })
    : [];
  return new Map(rows.map((x) => [x.id, x]));
}
export async function requests(
  m: EntityManager,
  c: Context,
  q: { page: number; limit: number; status?: string; actionId?: string; requestedBy?: string },
  id?: string,
  lock = false,
) {
  if (!c.admin && !c.client) throw new ApiError(403, 'Approval access restricted.');
  const qb = m
    .createQueryBuilder(Retask, 't')
    .innerJoin('t.item', 'a')
    .where('a.projectId=:project', { project: c.project.id })
    .andWhere(scope(c), { actor: c.user });
  if (c.client) qb.andWhere('t.requestedBy=:actor');
  for (const key of ['status', 'actionId', 'requestedBy'] as const)
    if (q[key]) qb.andWhere({ [key]: q[key] });
  if (id) qb.andWhere({ id });
  if (lock) {
    const row = await qb.setLock('pessimistic_write').getOne();
    if (!row) throw new ApiError(404, 'Request not found.', 'RETASK_REQUEST_NOT_FOUND');
    return { rows: [row], total: 1 };
  }
  qb.addSelect(['a.id', 'a.taskCategoryId']);
  const [rows, total] = await qb
    .orderBy('t.createdAt', 'DESC')
    .addOrderBy('t.id', 'DESC')
    .offset((q.page - 1) * q.limit)
    .limit(q.limit)
    .getManyAndCount();
  if (id && !rows.length) throw new ApiError(404, 'Request not found.', 'RETASK_REQUEST_NOT_FOUND');
  const ids = new Set<string>();
  for (const row of rows) {
    const proposed = (row.proposedChanges as { taskCategoryId?: string | null }).taskCategoryId;
    if (proposed) ids.add(proposed);
    if (row.item.taskCategoryId) ids.add(row.item.taskCategoryId);
  }
  const categories = await categoryMap(m, c.project.id, [...ids], true);
  for (const row of rows) {
    const proposed = (row.proposedChanges as { taskCategoryId?: string | null }).taskCategoryId;
    Object.assign(row, {
      currentTaskCategory: categories.get(row.item.taskCategoryId ?? '') ?? null,
      ...(proposed !== undefined
        ? { proposedTaskCategory: categories.get(proposed ?? '') ?? null }
        : {}),
      item: undefined,
    });
  }
  return { rows, total };
}
