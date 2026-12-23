import { source } from '../database/data-source';
import { Access } from '../interfaces/access.interface';
import {
  actions,
  actionWhere,
  bucket,
  defaultDates,
  Filters,
  Report,
  reportScope,
  numbers,
  progress,
  countIf,
} from './statistics.service';
import { queue, visibleModules } from './approval.service';
import { settings } from '../config/env';
import { ApiError } from '../utils/api-error';
import { today } from '../utils/action-tracker-flag';
import { schedule } from '../utils/content-calendar-date';
import { Temporal } from '@js-temporal/polyfill';
const modules: Record<string, string> = {
  companies: 'dashboard',
  projects: 'dashboard',
  employees: 'action_tracker',
  'work-hours': 'action_tracker',
  'action-tracker': 'action_tracker',
  'content-calendar': 'content_calendar',
  'document-library': 'documents',
  'password-management': 'passwords',
  approvals: 'approvals',
  'upcoming-deadlines': 'action_tracker',
  'recent-activity': 'action_tracker',
  trends: 'action_tracker',
};
export function widgets(a: Access) {
  const disabled = settings.DASHBOARD_DISABLED_WIDGETS?.split(',') ?? [];
  return Object.entries(modules)
    .map(([key, module], defaultOrder) => ({
      key,
      module,
      defaultOrder,
      title: key.replaceAll('-', ' '),
      enabled: !disabled.includes(key),
      requiredPermission: 'project.' + module + '.view',
      supportedFilters: [
        'companyId',
        'projectId',
        ...(module === 'dashboard' ? [] : ['fromDate', 'toDate']),
        ...(module === 'action_tracker'
          ? ['employeeId', 'status', 'priority', 'taskCategoryId', 'uncategorized']
          : []),
        ...(key === 'trends' ? ['groupBy'] : []),
        ...(module === 'approvals' ? ['module', 'approvalStatus'] : []),
      ],
    }))
    .filter(
      (w) =>
        w.enabled &&
        a.permissions.includes(w.requiredPermission) &&
        (w.module !== 'action_tracker' || visibleModules(a).includes('ACTION_TRACKER')),
    );
}
async function totals(r: Report) {
  const { a, projects, ids, q, run, allowed } = r;
  const activeCompanies = new Set(projects.map((p) => p.companyId)).size;
  if (!a.isSuperAdmin) return { activeCompanies, activeProjects: ids.length };
  const company =
    q.companyId || q.projectId
      ? ' AND c.id IN (SELECT company_id FROM projects WHERE ' + allowed('id') + ')'
      : '';
  const project = q.projectId
    ? ' AND ' + allowed('p.id')
    : q.companyId
      ? ' AND p.company_id=:companyId'
      : '';
  const users =
    q.projectId || q.companyId
      ? ' AND (EXISTS (SELECT 1 FROM user_projects up WHERE up.user_id=u.id AND ' +
        allowed('up.project_id') +
        ') OR (u.company_id IN (SELECT company_id FROM projects WHERE ' +
        allowed('id') +
        ') AND u.restrict_projects=:off))'
      : '';
  const counts = numbers(
    (
      await run(`SELECT (SELECT COUNT(*) FROM companies c WHERE c.deleted_at IS NULL${company}) AS companies,
 (SELECT COUNT(*) FROM projects p WHERE p.deleted_at IS NULL${project}) AS projects,
 COUNT(CASE WHEN ro.seed_key='client' THEN 1 END) AS clients,
 COUNT(CASE WHEN ro.seed_key IS NULL OR ro.seed_key<>'client' THEN 1 END) AS employees
 FROM users u JOIN roles ro ON ro.id=u.role_id WHERE u.deleted_at IS NULL AND ro.is_system_role=:off${users}`)
    )[0],
  );
  return {
    ...counts,
    activeCompanies: company
      ? activeCompanies
      : Number(
          (
            await run(
              'SELECT COUNT(*) AS n FROM companies WHERE is_active=:enabled AND deleted_at IS NULL',
            )
          )[0].n,
        ),
    activeProjects: ids.length,
  };
}
async function approvals(r: Report, widget: string) {
  const b = queue(source.manager, r.a, r.ids)
    .select('v.module', 'module')
    .addSelect('v.status', 'status')
    .addSelect('COUNT(*)', 'total')
    .groupBy('v.module,v.status');
  const moduleFilters: Record<string, string[]> = {
    'action-tracker': ['ACTION_TRACKER', 'ACTION_RETASK'],
    'content-calendar': ['CONTENT_CALENDAR'],
    'document-library': ['DOCUMENT_LIBRARY'],
  };
  if (moduleFilters[widget])
    b.andWhere('v.module IN (:...subset)', { subset: moduleFilters[widget] });
  if (r.q.module) b.andWhere('v.module=:filter', { filter: r.q.module });
  if (r.q.approvalStatus) b.andWhere('v.status=:status', { status: r.q.approvalStatus });
  if (r.q.fromDate)
    b.andWhere('CAST(v.created_at AS date) BETWEEN :start AND :end', {
      start: r.q.fromDate,
      end: r.q.toDate,
    });
  const distribution = (await b.getRawMany()).map((x) => ({ ...x, total: Number(x.total) }));
  const count = (status: string, module?: string) =>
    distribution
      .filter((x) => x.status === status && (!module || x.module === module))
      .reduce((n, x) => n + x.total, 0);
  return {
    distribution,
    pending: count('PENDING'),
    approved: count('APPROVED'),
    rejected: count('REJECTED'),
    pendingRetasks: count('PENDING', 'ACTION_RETASK'),
  };
}
async function calendar(r: Report) {
  const { run, allowed, dates } = r;
  const where =
    'deleted_at IS NULL AND is_active=:enabled AND ' +
    allowed('project_id') +
    dates('publish_date');
  const rows = await run(
    `SELECT status,format,COUNT(*) AS total,${countIf("status NOT IN ('PUBLISHED','CANCELLED') AND scheduled_at<:now")} AS overdue,${countIf("status NOT IN ('PUBLISHED','CANCELLED') AND scheduled_at>=:now")} AS upcoming FROM content_calendars WHERE ${where} GROUP BY status,format`,
  );
  const sum = (key: string, status?: string) =>
    rows.reduce((n, x) => n + (!status || x.status === status ? Number(x[key]) : 0), 0);
  const published = sum('total', 'PUBLISHED'),
    eligible = sum('total') - sum('total', 'CANCELLED');
  const zones = await run(
    'SELECT DISTINCT timezone FROM content_calendars WHERE ' + where + " AND status='PUBLISHED'",
  );
  const cutoffs = zones.map((row, i) => {
    const zone = String(row.timezone);
    Object.assign(r.params, {
      ['zone' + i]: zone,
      ['cut' + i]: schedule(
        Temporal.PlainDate.from(today(new Date(), zone)).subtract({ days: 6 }).toString(),
        '00:00',
        zone,
      ),
    });
    return '(timezone=:zone' + i + ' AND published_at<:cut' + i + ')';
  });
  const reviewDue = zones.length
    ? Number(
        (
          await run(
            'SELECT COUNT(*) AS n FROM content_calendars WHERE ' +
              where +
              " AND status='PUBLISHED' AND (" +
              cutoffs.join(' OR ') +
              ')',
          )
        )[0].n,
      )
    : 0;
  return {
    total: sum('total'),
    published,
    scheduled: sum('total', 'SCHEDULED'),
    upcomingCount: sum('upcoming'),
    planned: sum('total', 'PLANNED'),
    checkBrief: sum('total', 'CHECK_BRIEF'),
    inDesign: sum('total', 'IN_DESIGN'),
    approved: sum('total', 'APPROVED'),
    pending: eligible - published,
    overdue: sum('overdue'),
    reviewDue,
    completionPercentage: progress(published, eligible),
    distribution: rows,
    upcoming: await run(
      'SELECT id,project_id,scheduled_at FROM content_calendars WHERE ' +
        where +
        " AND status NOT IN ('PUBLISHED','CANCELLED') AND scheduled_at>=:now ORDER BY scheduled_at OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY",
    ),
  };
}
async function documents(r: Report) {
  const { run, allowed, dates } = r;
  const where =
    'deleted_at IS NULL AND ' + allowed('project_id') + dates('CAST(created_at AS date)');
  const rows = await run(
    'SELECT file_type,COUNT(*) AS n,SUM(file_size) AS bytes FROM document_files WHERE ' +
      where +
      ' GROUP BY file_type',
  );
  const sum = (field: string, type?: string) =>
    rows.reduce((n, x) => n + (!type || x.file_type === type ? Number(x[field]) : 0), 0);
  const activity =
    allowed('project_id') +
    dates('CAST(created_at AS date)') +
    (r.a.isSuperAdmin ? '' : ' AND performed_by=:actor');
  return {
    files: sum('n'),
    documents: sum('n', 'DOCUMENT'),
    images: sum('n', 'IMAGE'),
    bytes: sum('bytes'),
    folders: Number((await run('SELECT COUNT(*) AS n FROM document_folders WHERE ' + where))[0].n),
    distribution: rows,
    recentUploads: await run(
      'SELECT id,project_id,created_at FROM document_files WHERE ' +
        where +
        ' ORDER BY created_at DESC OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY',
    ),
    recentActivity: await run(
      'SELECT action,created_at FROM document_activities WHERE ' +
        activity +
        ' ORDER BY created_at DESC OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY',
    ),
    downloads: Number(
      (
        await run(
          'SELECT COUNT(*) AS n FROM document_activities WHERE ' +
            activity +
            " AND action IN ('FILE_DOWNLOADED','BULK_DOWNLOAD')",
        )
      )[0].n,
    ),
  };
}
async function passwords(r: Report) {
  const { run, allowed, dates } = r;
  const where =
    allowed('p.project_id') +
    ' AND p.deleted_at IS NULL AND g.user_id=:actor AND g.revoked_at IS NULL';
  const join = ' FROM project_passwords p JOIN password_access_grants g ON g.password_id=p.id ';
  const result = numbers(
    (
      await run(
        `SELECT COUNT(*) AS accessible,COUNT(DISTINCT p.category_id) AS categories,${countIf('p.is_active=:enabled')} AS active,${countIf('p.updated_at>=:weekAgo')} AS recent${join} WHERE ${where}${dates('CAST(p.updated_at AS date)')}`,
      )
    )[0],
  );
  const otp = numbers(
    (
      await run(
        'SELECT COUNT(*) AS issued,COUNT(ch.used_at) AS verified' +
          join +
          ' JOIN password_challenges ch ON ch.grant_id=g.id WHERE ' +
          where +
          dates('CAST(ch.created_at AS date)'),
      )
    )[0],
  );
  return {
    ...result,
    activeGrants: result.accessible,
    otp,
    recentAccess: await run(
      'SELECT h.created_at' +
        join +
        ' JOIN password_audit_logs h ON h.password_id=p.id WHERE ' +
        where +
        " AND h.created_by=:actor AND h.action='PASSWORD_REVEALED'" +
        dates('CAST(h.created_at AS date)') +
        ' ORDER BY h.created_at DESC OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY',
    ),
  };
}
async function trends(input: Report) {
  const r = reportScope(input.a, defaultDates(input.q));
  const series = async (field: string, logs = false) => {
    const period = bucket(field, r.q.groupBy);
    return (
      await r.run(
        `SELECT ${period} AS period,${logs ? 'SUM(l.hours)' : 'COUNT(*)'} AS value FROM action_tracker_items a ${logs ? 'JOIN action_work_logs l ON l.action_id=a.id AND l.deleted_at IS NULL' : ''} WHERE ${actionWhere(r, logs)}${r.dates('CAST(' + field + ' AS date)')} GROUP BY ${period} ORDER BY ${period}`,
      )
    ).map((x) => ({ ...x, value: Number(x.value) }));
  };
  return {
    fromDate: r.q.fromDate,
    toDate: r.q.toDate,
    groupBy: r.q.groupBy,
    created: await series('a.date_raised'),
    completed: await series('a.completed_at'),
    worked: await series('l.work_date', true),
  };
}
export async function dashboard(a: Access, key: string, q: Filters) {
  const available = widgets(a),
    r = reportScope(a, q);
  const has = (name: string) => available.some((w) => w.key === name);
  if (key === 'configuration') return available;
  if (key !== 'overview' && !has(key))
    throw new ApiError(403, 'Widget unavailable', 'DASHBOARD_ACCESS_DENIED');
  const include = (name: string) => has(name) && (key === name || key === 'overview');
  const result: Record<string, unknown> = {};
  if (include('companies') || include('projects')) result.totals = await totals(r);
  if (include('projects'))
    result.projects = r.projects.slice((q.page - 1) * q.limit, q.page * q.limit);
  if (include('companies'))
    result.companies = [...new Map(r.projects.map((p) => [p.companyId, p.company])).values()].slice(
      (q.page - 1) * q.limit,
      q.page * q.limit,
    );
  if (has('action-tracker') && (key === 'companies' || key === 'projects'))
    result.progress = await actions(r, key === 'companies' ? 'company' : 'project');
  if (include('action-tracker') || include('work-hours')) result.actions = await actions(r);
  if (include('employees')) result.employees = await actions(r, 'employee');
  if (include('upcoming-deadlines'))
    result.deadlines = await r.run(
      'SELECT a.id,a.project_id,a.due_date,a.priority FROM action_tracker_items a WHERE ' +
        actionWhere(r) +
        " AND a.status<>'COMPLETED' AND a.due_date>=:today" +
        r.dates('a.due_date') +
        ' ORDER BY a.due_date,a.id' +
        r.paging,
    );
  if (include('recent-activity'))
    result.activity = await r.run(
      'SELECT a.id,a.project_id,h.event_type,h.created_at FROM action_activity h JOIN action_tracker_items a ON h.action_id=a.id WHERE ' +
        actionWhere(r) +
        r.dates('CAST(h.created_at AS date)') +
        (r.client
          ? " AND (h.event_type<>'UPDATE_ADDED' OR h.note_visibility='CLIENT_VISIBLE')"
          : r.personal
            ? " AND h.event_type NOT LIKE 'RETASK%'"
            : '') +
        ' ORDER BY h.created_at DESC,h.id' +
        r.paging,
    );
  if (include('content-calendar')) result.content = await calendar(r);
  if (include('document-library')) result.documents = await documents(r);
  if (include('password-management')) result.credentials = await passwords(r);
  if (
    include('approvals') ||
    (has('approvals') && ['action-tracker', 'document-library', 'content-calendar'].includes(key))
  )
    result.approvals = await approvals(r, key);
  if (key === 'trends') result.trends = await trends(r);
  return result;
}
