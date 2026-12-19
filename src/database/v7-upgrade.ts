import { MigrationInterface, QueryRunner, Table, TableForeignKey } from 'typeorm';
import { z } from 'zod';
import { initialCompany, settings } from '../config/env';
import { Company } from '../entities/company.entity';
import { lockAccess } from './dialect';
import { normalize } from '../validators/project.validator';
const retained = [
  'projects',
  'users',
  'user_projects',
  'password_categories',
  'project_passwords',
  'password_recipients',
  'password_audit_logs',
  'content_calendars',
  'action_tracker_items',
  'action_retask_requests',
  'document_folders',
  'document_files',
];
async function counts(q: QueryRunner) {
  const totals: Record<string, number> = {};
  for (const table of retained)
    totals[table] = Number((await q.query('SELECT COUNT(*) AS n FROM ' + table))[0].n);
  return totals;
}
const mapping = (raw?: string) =>
  z
    .record(z.guid(), z.string().transform(normalize).pipe(z.string().min(2).max(200)))
    .parse(JSON.parse(raw || '{}'));
export async function preflight(q: QueryRunner) {
  const initial = initialCompany();
  if (!(await q.hasTable('projects'))) {
    console.log('V7 fresh installation');
    return;
  }
  const before = await counts(q);
  if (await q.hasColumn('projects', 'company_id')) {
    if (!(await q.hasTable('password_challenges')) || !(await q.hasTable('approval_requests')))
      throw Error('Partial V7 schema');
    console.log('Existing V7 schema', before);
    return;
  }
  const overrides = mapping(settings.PROJECT_COMPANY_MAP),
    clients = mapping(settings.CLIENT_COMPANY_MAP);
  const projects = new Map<string, string>(),
    assignments = new Map<string, string>();
  const unmapped: string[] = [],
    ambiguous: string[] = [];
  const rows: { id: string; name: string }[] = await q.query('SELECT id,name FROM projects');
  for (const p of rows) {
    const name =
      overrides[p.id.toLowerCase()] ??
      (['healtheria', 'cleopia', 'cleopia fragrances'].includes(normalize(p.name).toLowerCase())
        ? initial
        : undefined);
    if (!name) unmapped.push(`${JSON.stringify(p.name)} (${p.id.toLowerCase()})`);
    else projects.set(p.id.toLowerCase(), name);
  }
  const clientsById = new Map<string, Set<string>>();
  for (const row of await q.query(
    "SELECT u.id,up.project_id FROM users u JOIN roles r ON u.role_id=r.id LEFT JOIN user_projects up ON up.user_id=u.id WHERE r.seed_key='client'",
  )) {
    const id = row.id.toLowerCase();
    if (!clientsById.has(id)) clientsById.set(id, new Set());
    const company = projects.get(row.project_id?.toLowerCase());
    if (company) clientsById.get(id)!.add(company.toLowerCase());
  }
  for (const [id, names] of clientsById) {
    const name = clients[id] ?? [...names][0];
    if (!name || names.size > 1 || (names.size && !names.has(name.toLowerCase())))
      ambiguous.push(id);
    else assignments.set(id, name);
  }
  console.log('V7 preflight', {
    before,
    companies: 0,
    clientAssignments: 0,
    plannedCompanies: new Set(
      [...projects.values(), ...assignments.values()].map((s) => s.toLowerCase()),
    ).size,
    plannedClients: assignments.size,
    unmapped,
    ambiguous,
  });
  const issues = [];
  if (unmapped.length)
    issues.push(
      `Set PROJECT_COMPANY_MAP to map each project ID to its verified company name. Missing owners for ${unmapped.join(', ')}.`,
    );
  if (ambiguous.length)
    issues.push(
      `Check CLIENT_COMPANY_MAP and user_projects for clients with missing or conflicting owners (${ambiguous.join(', ')}).`,
    );
  if (issues.length) throw Error(issues.join(' '));
  return { before, projects, assignments };
}
async function create(q: QueryRunner, name: string) {
  const meta = q.connection.getMetadata(name),
    driver = q.connection.driver;
  const table = Table.create(meta, driver);
  table.foreignKeys = meta.foreignKeys.map((f) => TableForeignKey.create(f, driver));
  await q.createTable(table);
}
export class WorkspaceV71798156800000 implements MigrationInterface {
  async up(q: QueryRunner) {
    if (!q.isTransactionActive) throw Error('V7 requires a transaction');
    await lockAccess(q.manager);
    const plan = await preflight(q);
    if (!plan) return;
    const ms = q.connection.options.type === 'mssql',
      type = ms ? 'uniqueidentifier' : 'uuid';
    const run = (sql: string) => q.query(sql);
    await create(q, 'companies');
    if (!ms) await run('CREATE UNIQUE INDEX company_normalized ON companies(lower(btrim(name)))');
    for (const table of ['projects', 'users'])
      await run('ALTER TABLE ' + table + ' ADD company_id ' + type + ' NULL');
    await run(
      'ALTER TABLE users ADD restrict_projects ' +
        (ms ? 'bit NOT NULL DEFAULT 0' : 'boolean NOT NULL DEFAULT false'),
    );
    const companies = new Map<string, string>();
    for (const [table, mapped] of [
      ['projects', plan.projects],
      ['users', plan.assignments],
    ] as const) {
      for (const [id, name] of mapped) {
        const key = name.toLowerCase();
        if (!companies.has(key)) companies.set(key, (await q.manager.save(Company, { name })).id);
        await q.query(
          'UPDATE ' +
            table +
            ' SET company_id=' +
            (ms ? '@0' : '$1') +
            (table === 'users' ? ',restrict_projects=' + (ms ? '1' : 'true') : '') +
            ' WHERE id=' +
            (ms ? '@1' : '$2'),
          [companies.get(key), id],
        );
      }
    }
    await run(
      'ALTER TABLE projects ALTER COLUMN company_id ' +
        (ms ? 'uniqueidentifier NOT NULL' : 'SET NOT NULL'),
    );
    await run('ALTER TABLE projects DROP CONSTRAINT "UQ_2187088ab5ef2a918473cb99007"');
    if (!ms) await run('DROP INDEX project_normalized');
    await run(
      'CREATE UNIQUE INDEX project_normalized ON projects(company_id,' +
        (ms ? 'name' : 'lower(btrim(name))') +
        ')',
    );
    for (const table of ['users', 'projects']) {
      const meta = q.connection.getMetadata(table);
      const fk = meta.foreignKeys.find((f) => f.columns[0].databaseName === 'company_id')!;
      const index = meta.indices.find(
        (i) => i.columns.length === 1 && i.columns[0].databaseName === 'company_id',
      )!;
      await run(
        'ALTER TABLE ' +
          table +
          ' ADD CONSTRAINT "' +
          fk.name +
          '" FOREIGN KEY(company_id) REFERENCES companies(id)',
      );
      await run('CREATE INDEX "' + index.name + '" ON ' + table + '(company_id)');
    }
    for (const table of [
      'company_assignment_history',
      'password_access_grants',
      'password_challenges',
      'email_logs',
      'action_work_logs',
      'approval_requests',
    ])
      await create(q, table);
    const yes = ms ? '1' : 'true';
    await run(
      `INSERT INTO company_assignment_history(user_id,company_id) SELECT id,company_id FROM users WHERE company_id IS NOT NULL`,
    );
    await run(`INSERT INTO password_access_grants(password_id,user_id,created_by,created_at)
 SELECT r.password_id,r.user_id,r.created_by,r.created_at FROM password_recipients r
 JOIN users u ON u.id=r.user_id JOIN roles ro ON ro.id=u.role_id JOIN project_passwords pw ON pw.id=r.password_id JOIN projects p ON p.id=pw.project_id
 WHERE r.recipient_type='ACCESS_GIVEN_TO' AND r.external_name IS NULL AND u.deleted_at IS NULL AND u.is_active=${yes} AND ro.is_active=${yes} AND ro.deleted_at IS NULL AND p.is_active=${yes} AND p.deleted_at IS NULL AND pw.deleted_at IS NULL
 AND ((ro.is_system_role=${yes} AND ro.system_key='super_admin') OR ((ro.seed_key IS NULL OR ro.seed_key<>'client' OR u.company_id=p.company_id) AND EXISTS(SELECT 1 FROM user_projects up WHERE up.user_id=u.id AND up.project_id=p.id)))`);
    const after = await counts(q),
      clientAssignments = Number(
        (await run('SELECT COUNT(*) AS n FROM users WHERE company_id IS NOT NULL'))[0].n,
      );
    if (
      JSON.stringify(after) !== JSON.stringify(plan.before) ||
      clientAssignments !== plan.assignments.size
    )
      throw Error('V7 integrity mismatch');
    console.log('V7 preserved', {
      after,
      companies: companies.size,
      clientAssignments,
      grants: await q.manager.count('PasswordGrant'),
    });
  }
  async down() {
    throw Error(
      'Restore the verified pre-V7 backup. Automatic downgrade would lose grants and work history.',
    );
  }
}
