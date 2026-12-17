import { EntityManager, In } from 'typeorm';
import { z } from 'zod';
import { ContentCalendar as Content } from '../entities/content-calendar.entity';
import { Project } from '../entities/project.entity';
import { source } from '../database/data-source';
import { Access, Policy } from '../interfaces/access.interface';
import { adminWrite } from './access.service';
import { lockActiveProjects } from './project.service';
import { ApiError } from '../utils/api-error';
import { menu } from '../constants/content-calendar';
import { headlineHash, review, schedule } from '../utils/content-calendar-date';
import * as v from '../validators/content-calendar.validator';
import { records, ordered } from '../repositories/content-calendar.repository';

export async function project(a: Access, id: string) {
  const p = a.projects.find((p) => p.id === id);
  if (p) return p;
  if (a.isSuperAdmin) {
    if (!(await source.manager.findOneBy(Project, { id })))
      throw new ApiError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
    throw new ApiError(409, 'Project inactive.', 'PROJECT_INACTIVE');
  }
  throw new ApiError(403, 'Project access denied.', 'PROJECT_ACCESS_DENIED');
}
export function write<T>(
  a: Access,
  policy: Policy,
  id: string,
  run: (m: EntityManager) => Promise<T>,
) {
  return adminWrite(a.account, policy, async (m, current) => {
    await lockActiveProjects(m, [id]);
    await project(current, id);
    return run(m);
  });
}
function flags(c: Content, now: Date) {
  return {
    isOverdue:
      !c.deletedAt && c.status !== 'PUBLISHED' && c.status !== 'CANCELLED' && c.scheduledAt < now,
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
    canReschedule: canEdit && c.status !== 'PUBLISHED',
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
    publishedAt: input.status === 'PUBLISHED' ? (input.publishedAt ?? new Date()) : null,
  };
}
export async function create(m: EntityManager, a: Access, projectId: string, input: v.Input) {
  const result = await m.insert(Content, prepare(input, projectId, a.account.id, 'MANUAL'));
  return dto((await records(m, projectId, [result.identifiers[0].id]))[0], a);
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
    return { deletedCount: ids.length };
  }
  const [first] = rows;
  if (action.kind === 'status') {
    const { status, publishedAt } = action.value;
    const published = rows.filter((c) => c.status === 'PUBLISHED');
    if (
      published.some(
        (c) => status !== 'PUBLISHED' || (publishedAt && +publishedAt !== +c.publishedAt!),
      )
    )
      throw new ApiError(
        409,
        'Publication status and timestamp are final.',
        'INVALID_CONTENT_STATUS',
      );
    const pending = rows.filter((c) => c.status !== 'PUBLISHED').map((c) => c.id);
    if (pending.length)
      await m.update(
        Content,
        { projectId, id: In(pending) },
        {
          status,
          publishedAt: status === 'PUBLISHED' ? (publishedAt ?? now) : null,
          updatedBy: user,
        },
      );
    if (multiple) return { updatedCount: pending.length };
  } else if (action.kind === 'move') {
    if (first.status === 'PUBLISHED')
      throw new ApiError(
        409,
        'Published content cannot be rescheduled.',
        'PUBLISHED_CONTENT_RESCHEDULE_RESTRICTED',
      );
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
  return dto((await records(m, projectId, ids))[0], a);
}
export async function calendar(projectId: string, q: v.Query, now: Date) {
  if (!q.fromDate || !q.toDate || Date.parse(q.toDate) - Date.parse(q.fromDate) >= 93 * 86400000)
    throw new ApiError(400, 'Select a range of 1 to 93 days.', 'INVALID_DATE_RANGE');
  const rows = await ordered(projectId, q, now, true)
    .select(
      [
        'id',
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
    contents: items.map((c) => ({
      id: c.id,
      publishTime: c.publishTime,
      timezone: c.timezone,
      format: c.format,
      focus: c.focus,
      headline: c.headline,
      status: c.status,
      ...flags(c, now),
    })),
  }));
}
