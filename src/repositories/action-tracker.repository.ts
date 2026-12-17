import { EntityManager, In } from 'typeorm';
import { source } from '../database/data-source';
import { sqlServer } from '../database/dialect';
import {
  ActionTrackerItem as Item,
  ActionTrackerUpdate as Update,
  ActionTrackerSetting as Setting,
} from '../entities/action-tracker.entity';
import { User } from '../entities/user.entity';
import { UserProject } from '../entities/user-project.entity';
import { SYSTEM } from '../constants/permissions';
import { priorities, statuses, flags } from '../constants/action-tracker';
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
export type Context = { project: ProjectInfo; user: string; day: string };
export const context = (project: ProjectInfo, user: string): Context => ({
  project,
  user,
  day: today(),
});
export function owners(m: EntityManager, projectId: string) {
  return m
    .createQueryBuilder(User, 'u')
    .innerJoin('u.role', 'r')
    .leftJoin(UserProject, 'link', 'link.userId=u.id AND link.projectId=:projectId', { projectId })
    .select(['u.id', 'u.name', 'u.firstName', 'u.lastName', 'u.email'])
    .where(
      'u.isActive=:active AND r.isActive=:active AND (link.userId IS NOT NULL OR (r.systemKey=:system AND r.isSystemRole=:active))',
      { active: true, system: SYSTEM },
    )
    .orderBy('u.name')
    .getMany();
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
export async function records(m: EntityManager, projectId: string, ids: string[]) {
  const rows = await m.findBy(Item, { projectId, id: In(ids) });
  if (rows.length !== ids.length) throw new ApiError(404, 'Action not found.', 'ACTION_NOT_FOUND');
  return rows;
}
const unit = 'COALESCE(a.businessUnit, :projectName)';
const rank =
  'CASE a.priority ' +
  priorities
    .map(({ value }, i) => "WHEN '" + value + "' THEN " + (priorities.length - i))
    .join(' ') +
  ' END';
function filtered(m: EntityManager, { project, user, day }: Context, q: Partial<Query>) {
  // A single indexed lookup per action keeps the join one-to-one for pagination.
  const latest =
    '(SELECT ' +
    (sqlServer ? 'TOP 1 ' : '') +
    'h.id FROM action_tracker_updates h WHERE h.action_id = a.id ORDER BY h.created_at DESC, h.id DESC' +
    (sqlServer ? '' : ' LIMIT 1') +
    ')';
  const qb = m
    .createQueryBuilder(Item, 'a')
    .withDeleted()
    .innerJoin('a.owner', 'u')
    .leftJoin(Update, 'n', 'n.id = ' + latest)
    .where('a.projectId = :projectId AND a.deletedAt IS NULL')
    .setParameters({
      projectId: project.id,
      projectName: project.name,
      actor: user,
      ...boundaries(day),
    });
  for (const key of ['priority', 'source', 'status', 'ownerId'] as const)
    if (q[key]) qb.andWhere({ [key]: q[key] });
  if (q.assignedToMe) qb.andWhere('a.ownerId = :actor');
  if (q.flag) qb.andWhere(conditions[q.flag]);
  if (q.person) qb.andWhere('LOWER(a.person) = LOWER(:person)', { person: q.person });
  if (q.businessUnit) qb.andWhere('LOWER(' + unit + ') = LOWER(:bu)', { bu: q.businessUnit });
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
        ['a.referenceNo', 'a.action', unit, 'a.person', 'u.name', 'a.whyItMatters', 'n.notes']
          .map((k) => 'LOWER(' + k + ") LIKE :term ESCAPE '!'")
          .join(' OR ') +
        ')',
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
    .addSelect(['u.id', 'u.name', 'u.email'])
    .addSelect('n.notes', 'latest');
  if (id)
    qb.andWhere('a.id = :id', { id }).addSelect(
      '(SELECT COUNT(*) FROM action_tracker_updates h WHERE h.action_id = a.id)',
      'updates',
    );
  const total = id || exporting ? 0 : await qb.getCount();
  if (q.sortBy)
    qb.orderBy(
      q.sortBy === 'priority'
        ? rank
        : q.sortBy === 'owner'
          ? 'u.name'
          : q.sortBy === 'businessUnit'
            ? unit
            : 'a.' + q.sortBy,
      q.sortOrder,
    );
  else
    qb.orderBy('CASE WHEN ' + open + ' THEN 0 ELSE 1 END')
      .addOrderBy('a.dueDate')
      .addOrderBy(rank, 'DESC');
  qb.addOrderBy('a.id')
    .offset(id || exporting ? 0 : ((q.page ?? 1) - 1) * (q.limit ?? 10))
    .limit(exporting ? 1001 : id ? 1 : (q.limit ?? 10));
  const { entities, raw } = await qb.getRawAndEntities();
  if (id && !entities.length) throw new ApiError(404, 'Action not found.', 'ACTION_NOT_FOUND');
  const rows = entities.map((a, i) => ({
    ...a,
    owner: { id: a.owner.id, name: a.owner.name, ...(exporting ? { email: a.owner.email } : {}) },
    businessUnit: a.businessUnit || ctx.project.name,
    latestUpdate: raw[i].latest as string | null,
    ...calculateActionFlag(a, ctx.day),
    ...(id ? { project: ctx.project, updateCount: Number(raw[i].updates) } : {}),
  }));
  return { rows, total };
}
export async function details(m: EntityManager, c: Context, id: string) {
  return (await items(m, c, {}, id)).rows[0];
}
export async function summary(c: Context, q: Query) {
  const qb = filtered(source.manager, c, q).select('COUNT(*)', 'totalActions');
  const counts = {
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
  const row = (await qb.getRawOne()) as Record<string, string | number>;
  const { critical, high, medium, low, ...out } = Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, Number(v)]),
  );
  return { ...out, priorities: { critical, high, medium, low } };
}
export async function history(c: Context, id: string, q: Pick<Query, 'page' | 'limit'>) {
  const m = source.manager;
  await records(m, c.project.id, [id]);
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
  const total = await qb.getCount();
  const rows = await qb
    .orderBy('n.createdAt', 'DESC')
    .addOrderBy('n.id', 'DESC')
    .offset((q.page - 1) * q.limit)
    .limit(q.limit)
    .getMany();
  return {
    total,
    rows: rows.map(({ id, notes, creator, createdAt }) => ({
      id,
      notes,
      createdBy: creator,
      createdAt,
    })),
  };
}
export async function dropdowns({ project }: Context) {
  async function values(key: string) {
    const rows = await source
      .createQueryBuilder(Item, 'a')
      .select(key, 'value')
      .distinct(true)
      .where({ projectId: project.id })
      .setParameter('projectName', project.name)
      .getRawMany<{ value: string }>();
    return rows.map((r) => r.value).sort();
  }
  return {
    priorities,
    statuses,
    flags,
    owners: (await owners(source.manager, project.id)).map(({ id, name, email }) => ({
      id,
      name,
      email,
    })),
    persons: await values('a.person'),
    businessUnits: await values(unit),
  };
}
