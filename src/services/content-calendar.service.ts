import { CalendarEvent } from '../entities/calendar-history.entity';
import { EntityManager, In } from 'typeorm';
import { z } from 'zod';
import { ContentCalendar as Content } from '../entities/content-calendar.entity';
import { Access } from '../interfaces/access.interface';
import { ApiError } from '../utils/api-error';
import { menu } from '../constants/content-calendar';
import { headlineHash, review, schedule } from '../utils/content-calendar-date';
import * as v from '../validators/content-calendar.validator';
import { records, ordered } from '../repositories/content-calendar.repository';

export { project, write } from './project-access.service';
function flags(c: Content, now: Date) {
  return {
    isOverdue:
      c.isActive &&
      !c.deletedAt &&
      c.status !== 'PUBLISHED' &&
      c.status !== 'CANCELLED' &&
      c.scheduledAt < now,
    ...review(c.publishedAt, c.timezone, now),
  };
}
export function dto(c: Content, a: Access, now = new Date()) {
  const canEdit = a.permissions.includes(menu + 'edit');
  return {
    ...c,
    ...flags(c, now),
    canEdit,
    canDelete: a.permissions.includes(menu + 'delete'),
    driveLocation: c.link,
    canReschedule: canEdit,
    canChangeStatus: a.permissions.includes(menu + 'change_status'),
  };
}
export function prepare(
  input: v.Input,
  projectId: string,
  user: string,
  source: Content['source'],
) {
  return {
    ...input,
    projectId,
    createdBy: user,
    source,
    headlineHash: headlineHash(input.headline),
    publishedAt:
      input.status === 'PUBLISHED'
        ? (input.publishedAt ?? (source === 'EXCEL' ? null : new Date()))
        : null,
  };
}
export async function audit(
  m: EntityManager,
  rows: Pick<Content, 'projectId' | 'id' | 'status' | 'publishedAt'>[],
  performedBy: string,
  action: string,
  batchId?: string,
  before: Content[] = [],
) {
  const previous = new Map(before.map((r) => [r.id, r]));
  for (let i = 0; i < rows.length; i += 100)
    await m.insert(
      CalendarEvent,
      rows
        .slice(i, i + 100)
        .map((r) => ({
          projectId: r.projectId,
          contentId: r.id,
          performedBy,
          action,
          batchId,
          status: r.status,
          publishedAt: r.publishedAt,
          previousStatus: previous.get(r.id)?.status,
          previousPublication: previous.get(r.id)?.publishedAt,
        })),
    );
}
export async function create(m: EntityManager, a: Access, projectId: string, input: v.Input) {
  const result = await m.insert(Content, prepare(input, projectId, a.account.id, 'MANUAL'));
  const rows = await records(m, projectId, [result.identifiers[0].id]);
  await audit(m, rows, a.account.id, 'CREATE');
  return dto(rows[0], a);
}
type Mutation =
  | { kind: 'edit'; value: z.infer<typeof v.edit> }
  | { kind: 'move'; value: z.infer<typeof v.move> }
  | { kind: 'status'; value: z.infer<typeof v.change> }
  | { kind: 'delete' };
export async function mutate(
  m: EntityManager,
  a: Access,
  projectId: string,
  ids: string[],
  action: Mutation,
  multiple: boolean,
) {
  const rows = await records(m, projectId, ids);
  const user = a.account.id,
    now = new Date();
  const where = { projectId, id: In(ids) };
  if (action.kind === 'delete') {
    await m.update(Content, where, { deletedAt: now, deletedBy: user, updatedBy: user });
    await audit(m, rows, user, 'DELETE');
    return { deletedCount: ids.length };
  }
  const [first] = rows;
  if (action.kind === 'status') {
    const { status, publishedAt } = action.value;
    const changing = rows.filter((r) => r.status !== status).map((r) => r.id);
    if (changing.length)
      await m.update(
        Content,
        { projectId, id: In(changing) },
        {
          status,
          publishedAt: status === 'PUBLISHED' ? (publishedAt ?? now) : null,
          updatedBy: user,
        },
      );
    if (!changing.length) return multiple ? { updatedCount: ids.length } : dto(first, a);
  } else if (action.kind === 'move') {
    const { publishDate, publishTime, timezone = first.timezone } = action.value;
    let scheduledAt: Date;
    try {
      scheduledAt = schedule(publishDate, publishTime, timezone);
    } catch {
      throw new ApiError(400, 'Invalid local time.', 'INVALID_PUBLISH_TIME');
    }
    await m.update(Content, where, {
      publishDate,
      publishTime,
      timezone,
      scheduledAt,
      updatedBy: user,
    });
  } else {
    const { headline } = action.value;
    await m.update(Content, where, {
      ...action.value,
      ...(headline ? { headlineHash: headlineHash(headline) } : {}),
      updatedBy: user,
    });
  }
  const after = await records(m, projectId, ids);
  const changed =
    action.kind === 'status'
      ? after.filter((row) => rows.some((old) => old.id === row.id && old.status !== row.status))
      : after;
  await audit(m, changed, user, action.kind.toUpperCase(), undefined, rows);
  return multiple ? { updatedCount: ids.length } : dto(after[0], a);
}
export async function calendar(projectId: string, q: v.Query, now: Date, a: Access) {
  if (!q.fromDate || !q.toDate || Date.parse(q.toDate) - Date.parse(q.fromDate) >= 93 * 86400000)
    throw new ApiError(400, 'Select a range of 1 to 93 days.', 'INVALID_DATE_RANGE');
  const rows = await ordered(projectId, q, now, true)
    .select(
      [
        'id',
        'link',
        'isActive',
        'publishDate',
        'publishTime',
        'scheduledAt',
        'timezone',
        'format',
        'focus',
        'headline',
        'status',
        'publishedAt',
      ].map((k) => 'c.' + k),
    )
    .getMany();
  const groups = new Map<string, Content[]>();
  for (const c of rows) {
    const contents = groups.get(c.publishDate) ?? [];
    groups.set(c.publishDate, contents);
    contents.push(c);
  }
  return Array.from(groups, ([date, items]) => ({
    date,
    total: items.length,
    contents: items.map((c) => dto(c, a, now)),
  }));
}
