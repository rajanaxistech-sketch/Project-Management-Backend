import { EntityManager, In } from 'typeorm';
import { source } from '../database/data-source';
import { ContentCalendar as Content } from '../entities/content-calendar.entity';
import { Query } from '../validators/content-calendar.validator';
import { term } from '../utils/pagination';
import { localDay } from '../utils/content-calendar-date';
import { formats, statuses } from '../constants/content-calendar';
import { ApiError } from '../utils/api-error';

export async function records(m: EntityManager, projectId: string, ids: string[]) {
  const rows = await m.findBy(Content, { projectId, isActive: true, id: In(ids) });
  if (rows.length !== ids.length)
    throw new ApiError(404, 'Content not found.', 'CONTENT_NOT_FOUND');
  return rows;
}
const working = "c.status NOT IN ('PUBLISHED','CANCELLED')";
const overdue = '(' + working + ' AND c.scheduledAt < :now)';
export function filtered(projectId: string, q: Query, now: Date) {
  const query = source
    .createQueryBuilder(Content, 'c')
    .where({ projectId, isActive: true })
    .setParameter('now', now);
  for (const key of ['format', 'status', 'platform', 'source'] as const)
    if (q[key]) query.andWhere({ [key]: q[key] });
  if (q.fromDate) query.andWhere('c.publishDate >= :start', { start: q.fromDate });
  if (q.toDate) query.andWhere('c.publishDate <= :end', { end: q.toDate });
  if (q.isOverdue !== undefined) query.andWhere((q.isOverdue ? '' : 'NOT ') + overdue);
  if (q.search)
    query.andWhere(
      '(' +
        ['focus', 'headline', 'businessGoal', 'caption', 'hashtags']
          .map((k) => 'LOWER(c.' + k + ") LIKE :term ESCAPE '!'")
          .join(' OR ') +
        ')',
      { term: term(q.search) },
    );
  return query;
}
export function ordered(projectId: string, q: Query, now: Date, chronological = false) {
  const query = filtered(projectId, q, now);
  if (!chronological) query.orderBy('c.' + q.sortBy, q.sortOrder);
  if (chronological || q.sortBy !== 'publishDate') query.addOrderBy('c.publishDate', 'ASC');
  if (chronological || q.sortBy !== 'publishTime') query.addOrderBy('c.publishTime', 'ASC');
  return query.addOrderBy('c.id', 'ASC');
}
const camel = (s: string) => s.toLowerCase().replace(/_./g, (v) => v[1].toUpperCase());
export async function summary(projectId: string, q: Query, now: Date) {
  const query = filtered(projectId, q, now);
  // One UTC cutoff per zone keeps both database engines independent of installed timezone tables.
  const zones = await query
    .clone()
    .select('c.timezone', 'zone')
    .distinct(true)
    .andWhere("c.status='PUBLISHED'")
    .getRawMany<{ zone: string }>();
  const due = zones.map(({ zone }, i) => {
    const cutoff = localDay(now, zone).subtract({ days: 6 }).toZonedDateTime(zone);
    query.setParameters({ ['z' + i]: zone, ['d' + i]: new Date(cutoff.epochMilliseconds) });
    return '(c.timezone=:z' + i + ' AND c.publishedAt < :d' + i + ')';
  });
  query.select('COUNT(*)', 'totalContent');
  function count(key: string, condition: string) {
    query.addSelect('SUM(CASE WHEN ' + condition + ' THEN 1 ELSE 0 END)', key);
  }
  for (const s of statuses) count(camel(s), "c.status='" + s + "'");
  for (const f of formats) count(camel(f), "c.format='" + f + "'");
  count('overdue', overdue);
  count('upcoming', working + ' AND c.scheduledAt >= :now');
  count('reviewDue', due.join(' OR ') || '1=0');
  const row = (await query.getRawOne()) as Record<string, string | number>;
  const counts = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)]));
  const { static: still, reel, carousel, ...totals } = counts;
  return { ...totals, formats: { static: still, reel, carousel } };
}
