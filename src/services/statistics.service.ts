import { z } from 'zod';
import { Temporal } from '@js-temporal/polyfill';
import { source } from '../database/data-source';
import { sqlServer } from '../database/dialect';
import { Access } from '../interfaces/access.interface';
import { uuid, listFields } from '../validators/common.validator';
import { Priority, Status, reviews } from '../constants/action-tracker';
import { today } from '../utils/action-tracker-flag';
import { context, scope } from '../repositories/action-tracker.repository';
import { ApiError } from '../utils/api-error';
import { modules } from './approval.service';
import { categoryFilters, validFilters } from '../validators/task-category.validator';
export const filters = z
  .strictObject({
    ...categoryFilters,
    companyId: uuid.optional(),
    projectId: uuid.optional(),
    employeeId: uuid.optional(),
    fromDate: z.iso.date().optional(),
    toDate: z.iso.date().optional(),
    status: z.enum(Status).optional(),
    priority: z.enum(Priority).optional(),
    module: modules.optional(),
    approvalStatus: z.enum(reviews).optional(),
    groupBy: z.enum(['DAY', 'WEEK', 'MONTH']).default('DAY'),
    page: listFields.page,
    limit: listFields.limit.default(50),
  })
  .refine(validFilters, 'Conflicting category filters')
  .refine(
    (q) =>
      (!q.fromDate && !q.toDate) ||
      (!!q.fromDate &&
        !!q.toDate &&
        q.fromDate <= q.toDate &&
        Date.parse(q.toDate) - Date.parse(q.fromDate) <= 365 * 86400000),
  );
export type Filters = z.infer<typeof filters>;
export function reportScope(a: Access, q: Filters) {
  const projects = a.projects.filter(
    (p) => (!q.companyId || q.companyId === p.companyId) && (!q.projectId || q.projectId === p.id),
  );
  const client = a.account.role.seedKey === 'client';
  const personal =
    !a.isSuperAdmin &&
    !client &&
    !(
      a.permissions.includes('project.dashboard.view') &&
      a.permissions.includes('project.dashboard.employee')
    );
  if (
    (!projects.length && (q.companyId || q.projectId)) ||
    (personal && q.employeeId && q.employeeId !== a.account.id)
  )
    throw new ApiError(403, 'Dashboard scope denied', 'DASHBOARD_ACCESS_DENIED');
  const ids = projects.map((p) => p.id),
    employeeId = personal ? a.account.id : q.employeeId;
  const params = {
    off: false,
    ...q,
    actor: a.account.id,
    employeeId,
    today: today(),
    now: new Date(),
    ids,
    enabled: true,
    weekAgo: new Date(Date.now() - 7 * 86400000),
  };
  const allowed = (field: string) => (ids.length ? field + ' IN (:...ids)' : '1=0');
  const dates = (field: string) =>
    q.fromDate ? ' AND ' + field + ' BETWEEN :fromDate AND :toDate' : '';
  const paging = ' OFFSET ' + (q.page - 1) * q.limit + ' ROWS FETCH NEXT ' + q.limit + ' ROWS ONLY';
  const run = async (sql: string) => {
    const [query, args] = source.driver.escapeQueryWithParameters(sql, params);
    return source.manager.query<Record<string, string | number | null>[]>(query, args);
  };
  return { a, q, personal, client, projects, ids, employeeId, params, allowed, dates, paging, run };
}
export type Report = ReturnType<typeof reportScope>;
export function actionWhere(r: Report, logs = false) {
  const { a, allowed, q, employeeId, personal, client } = r;
  const c = context({ id: '', name: '' }, a);
  const visible =
    !personal && !client
      ? '1=1'
      : logs && personal
        ? 'l.user_id=:actor'
        : scope(c).replace('a.createdBy', 'a.created_by').replace('a.ownerId', 'a.owner_id');
  return [
    allowed('a.project_id'),
    'a.deleted_at IS NULL',
    "a.status<>'CANCELLED'",
    visible,
    employeeId ? (logs ? 'l.user_id' : 'a.owner_id') + '=:employeeId' : '1=1',
    q.status ? 'a.status=:status' : '1=1',
    q.taskCategoryId
      ? 'a.task_category_id=:taskCategoryId'
      : q.uncategorized
        ? 'a.task_category_id IS NULL'
        : '1=1',
    q.priority ? 'a.priority=:priority' : '1=1',
  ].join(' AND ');
}
export function numbers(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value ?? 0)]));
}
export const countIf = (condition: string) => 'COUNT(CASE WHEN ' + condition + ' THEN 1 END)';
export function progress(completed: number, total: number) {
  return total ? Math.round((completed * 10000) / total) / 100 : null;
}
export async function actions(
  r: Report,
  group: 'company' | 'project' | 'employee' | 'total' = 'total',
) {
  const { dates, run, paging } = r;
  // Attribute estimates to the current owner. Attribute hours to the actual worker.
  // Aggregate logs first so that multiple entries cannot multiply estimates.
  const metrics: Record<string, string> = {
    totalActions: 'COUNT(action_id)',
    assignedActions: countIf('owner_id IS NOT NULL AND action_id IS NOT NULL'),
    unassignedActions: countIf('owner_id IS NULL AND action_id IS NOT NULL'),
    completedActions: countIf("status='COMPLETED'"),
    pendingActions: countIf("status<>'COMPLETED'"),
    overdueActions: countIf("status<>'COMPLETED' AND due_date<:today"),
    todayActions: countIf('due_date=:today'),
    inProgress: countIf("status='IN_PROGRESS'"),
    waitingOnUs: countIf("status='WAITING_ON_US'"),
    waitingOnThem: countIf("status='WAITING_ON_THEM'"),
    onHold: countIf("status='ON_HOLD'"),
    unestimatedActions: countIf('estimate IS NULL AND action_id IS NOT NULL'),
    estimatedHours: 'SUM(estimate)',
    workedHours: 'SUM(worked)',
    remainingHours:
      "SUM(CASE WHEN status<>'COMPLETED' AND estimate>actual THEN estimate-actual ELSE 0 END)",
    overrunHours: 'SUM(CASE WHEN actual>estimate THEN actual-estimate ELSE 0 END)',
  };
  for (const p of Object.values(Priority))
    metrics[p.toLowerCase() + 'Actions'] = countIf("priority='" + p + "'");
  const employee = group === 'employee';
  const keys =
    group === 'company'
      ? ['p.company_id']
      : group === 'project'
        ? ['p.company_id', 'x.project_id']
        : employee
          ? ['p.company_id', 'x.project_id', 'x.worker', 'u.name']
          : [];
  const sql = `SELECT ${keys.length ? keys.join(',') + ',' : ''}${Object.values(metrics)
    .map((v, i) => v + ' AS m' + i)
    .join(',')}
 FROM (SELECT a.project_id,a.id AS action_id,a.status,a.priority,a.owner_id,a.owner_id AS worker,a.due_date,a.estimated_hours AS estimate,COALESCE(t.hours,0) AS actual,0 AS worked
 FROM action_tracker_items a LEFT JOIN (SELECT action_id,SUM(hours) AS hours FROM action_work_logs WHERE deleted_at IS NULL AND ${r.allowed('project_id')} GROUP BY action_id) t ON t.action_id=a.id
 WHERE ${actionWhere(r)}${dates('a.date_raised')}${employee ? ' AND a.owner_id IS NOT NULL' : ''}
 UNION ALL SELECT a.project_id,NULL,NULL,NULL,NULL,l.user_id,NULL,NULL,NULL,l.hours
 FROM action_work_logs l JOIN action_tracker_items a ON a.id=l.action_id AND a.project_id=l.project_id
 WHERE l.deleted_at IS NULL AND ${actionWhere(r, true)}${dates('l.work_date')}) x
 JOIN projects p ON p.id=x.project_id ${employee ? 'JOIN users u ON u.id=x.worker' : ''}
 ${keys.length ? 'GROUP BY ' + keys.join(',') + ' ORDER BY ' + keys.join(',') + paging : ''}`;
  const rows = (await run(sql)).map((row) => {
    const data = Object.fromEntries(
      Object.keys(metrics).map((k, i) => [k, Number(row['m' + i] ?? 0)]),
    );
    return {
      companyId: row.company_id,
      projectId: row.project_id,
      employeeId: row.worker,
      employeeName: row.name,
      ...data,
      estimatedHours: data.unestimatedActions === data.totalActions ? null : data.estimatedHours,
      completionPercentage: progress(data.completedActions, data.totalActions),
    };
  });
  return group === 'total' ? rows[0] : rows;
}
export function workSummary(a: Access, projectId: string, input: unknown, employees: boolean) {
  const q = filters.parse(input);
  if (q.projectId && projectId !== q.projectId) throw new ApiError(403, 'Project mismatch');
  return actions(reportScope(a, { ...q, projectId }), employees ? 'employee' : 'total');
}
export function bucket(field: string, unit: Filters['groupBy']) {
  const date = 'CAST(' + field + ' AS date)';
  if (unit === 'DAY') return date;
  if (!sqlServer) return "CAST(date_trunc('" + unit.toLowerCase() + "'," + date + ') AS date)';
  return unit === 'MONTH'
    ? 'DATEFROMPARTS(YEAR(' + date + '),MONTH(' + date + '),1)'
    : "DATEADD(day,-((DATEDIFF(day,'19000101'," + date + ')%7+7)%7),' + date + ')';
}
export function defaultDates(q: Filters) {
  return q.fromDate
    ? q
    : {
        ...q,
        fromDate: Temporal.PlainDate.from(today()).subtract({ days: 29 }).toString(),
        toDate: today(),
      };
}
