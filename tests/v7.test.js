const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

require('ts-node/register/transpile-only');
test('V7 workspace, grant, OTP, work, approval and dashboard lifecycle', async (t) => {
  const cwd = process.cwd(),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-test-'));

  const sql = process.env.V7_SQL_DIR,
    port = process.env.V7_PG_PORT;
  const db = sql || port ? null : new PGlite();
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = require('node:crypto')
    .randomBytes(32)
    .toString('base64');
  process.env.PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION = 'v1';
  process.env.PASSWORD_OTP_SECRET = randomUUID();
  process.env.PASSWORD_OTP_WINDOW_LIMIT = '15';
  t.after(async () => {
    process.chdir(cwd);
    await db?.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  });
  process.chdir(temp);
  fs.mkdirSync('env');
  fs.writeFileSync('.env', 'APP_ENV=stage');
  let password = randomUUID();
  fs.writeFileSync(
    'env/.env.stage',
    `INITIAL_COMPANY_NAME=Fixture
DB_HOST=127.0.0.1
DB_PORT=${port || 5432}
DB_NAME=postgres
DB_USERNAME=test
DB_PASSWORD=${process.env.V7_PG_PASSWORD || 'test'}
DB_SSL=false
JWT_SECRET=${randomUUID()}
JWT_EXPIRES_IN=1h
PORT=5000
APP_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000
ADMIN_EMAIL=admin@example.com
ADMIN_NAME=Admin
ADMIN_PASSWORD=${password}
SMTP_HOST=invalid
SMTP_PORT=465
SMTP_USER=test
SMTP_PASSWORD=test
EMAIL_FROM=test@example.com`,
  );
  if (sql) {
    process.chdir(sql);
    const local = require('dotenv').parse(fs.readFileSync('env/.env.local'));
    assert.equal(local.LOCAL_DB_HOST, '127.0.0.1');
    assert.match(local.LOCAL_DB_NAME, /^pms_[a-f0-9]+_test$/);
    password = local.ADMIN_PASSWORD;
  }
  const { source } = require('../src/database/data-source');
  // Only substitute the connection transport. Execute migrations, transactions and SQL in PGlite.
  const conn = new EventEmitter();
  conn.query = async (sql, params) => {
    const raw = params?.length ? await db.query(sql, params) : (await db.exec(sql)).at(-1);
    return {
      ...raw,
      command: sql.trim().split(/\s/)[0],
      rowCount: raw?.affectedRows ?? raw?.rows.length,
    };
  };
  if (db)
    source.driver.createPool = async () => ({
      connect: (cb) => cb(null, conn, () => {}),
      end: (cb) => cb(),
    });
  source.logger.logQueryError = (err) => console.error(String(err));
  await source.initialize();
  t.after(() => source.destroy());

  const m = source.manager;
  if (!db) {
    const runner = source.createQueryRunner();
    try {
      assert.equal(await runner.hasTable('users'), false);
    } finally {
      await runner.release();
    }
  }
  const v8 = source.migrations.find(
    (migration) =>
      migration.name?.startsWith('CalendarV8') ||
      migration.constructor.name.startsWith('CalendarV8'),
  );
  assert.ok(v8);
  source.migrations = source.migrations.filter((migration) => migration !== v8);
  await source.runMigrations();
  for (const key of ['role', 'permission', 'admin'])
    await Object.values(require('../src/database/seeders/' + key + '.seeder'))[0](m);
  const admin = await m.findOneByOrFail('User', { email: 'admin@example.com' });
  const seed = require('../src/database/seeders/project.seeder').seedProjects;
  assert.equal(await seed(m, admin.id), 2);
  assert.equal(await seed(m, admin.id), 0);
  await t.test('V8 preserves legacy READY records, IDs and links', async () => {
    const project = await m.findOneByOrFail('Project', { key: 'healtheria' });
    const id = randomUUID(),
      link = 'https://drive.google.com/example?tab=1';
    await m.insert('ContentCalendar', {
      id,
      projectId: project.id,
      format: 'STATIC',
      status: 'READY',
      headline: 'Legacy',
      focus: 'Example',
      headlineHash: 'f'.repeat(64),
      publishDate: '2020-01-01',
      publishTime: '12:30',
      scheduledAt: new Date('2020-01-01T12:30:00Z'),
      link,
    });
    const before = await m.findOneByOrFail('ContentCalendar', { id });
    source.migrations.push(v8);
    await source.runMigrations();
    assert.deepEqual(await source.runMigrations(), []);
    assert.deepEqual(await m.findOneByOrFail('ContentCalendar', { id }), before);
    await m.softDelete('ContentCalendar', id);
  });
  const mail = require('../src/config/mail'),
    sent = [];
  mail.transport = {
    sendMail: async (message) => {
      sent.push(message);
      return { messageId: 'mock' };
    },
  };
  const server = require('../src/app').app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port + '/api/v1/';
  let token = '';
  async function api(method, url, body, status = 200, actor = token) {
    const res = await fetch(root + url, {
      method,
      headers: {
        Authorization: 'Bearer ' + actor,
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    assert.equal(
      res.status,
      status,
      method + ' ' + url + ' ' + json.message + ' ' + (json.code || ''),
    );
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return json.data;
  }
  const login = async (email) => (await api('POST', 'auth/login', { email, password })).token;
  token = await login(admin.email);
  const get = (url, actor, status) => api('GET', url, undefined, status, actor);
  const post = (url, body, actor, status = 201) => api('POST', url, body, status, actor);
  const companyId = (await get('companies'))[0].id;
  const two = await post('companies', { name: '  New   Company ' });
  assert.equal(two.name, 'New Company');
  await post('companies', { name: 'new company' }, token, 409);
  await post('companies', { name: 'X', createdBy: admin.id }, token, 400);
  const unused = await post('companies', { name: 'Unused' });
  await api('PATCH', 'companies/' + unused.id + '/status', { isActive: false });
  await post('projects', { name: 'Blocked', companyId: unused.id }, token, 409);
  await api('DELETE', 'companies/' + unused.id);
  const outside = await post('projects', { name: 'Healtheria', companyId: two.id });
  await post('projects', { name: 'HEALTHERIA', companyId }, token, 409);
  const [p, second] = await get('projects/dropdown?companyId=' + companyId);
  await api('PATCH', 'projects/' + p.id, { companyId: two.id }, 400);
  await api('DELETE', 'companies/' + companyId, undefined, 409);
  await api('PATCH', 'companies/' + companyId + '/status', { isActive: false }, 409);
  await api('PATCH', 'companies/' + companyId, { name: 'Updated company' });
  assert.equal((await get('companies/' + companyId + '/usage')).projectCount, 2);
  const member = async (seedKey) => {
    const role = await m.findOneByOrFail('Role', { seedKey });
    for (const key of [
      'project.action_tracker.view',
      'project.action_tracker.edit',
      'project.action_tracker.create',
      'project.action_tracker.work',
      'project.passwords.view',
      'project.passwords.reveal',
      'project.dashboard.view',
      'project.approvals.view',
      'project.approvals.submit',
    ]) {
      const permission = await m.findOneByOrFail('Permission', { key });
      await m.insert('RolePermission', { roleId: role.id, permissionId: permission.id });
    }
    const data = { firstName: seedKey, roleId: role.id, email: seedKey + '@example.com', password };
    if (seedKey === 'client') await post('settings/users', data, token, 400);
    const u = await post('settings/users', {
      ...data,
      ...(seedKey === 'client' ? { companyId } : { projectIds: [p.id, outside.id] }),
    });
    return { ...u, roleId: role.id, token: await login(u.email) };
  };
  const client = await member('client'),
    dev = await member('developer');
  assert.equal((await get('workspaces', client.token)).totalProjects, 2);
  assert.equal((await get('workspaces', dev.token)).totalCompanies, 2);
  await get('workspaces/context?companyId=' + two.id + '&projectId=' + p.id, dev.token, 403);
  await get('dashboard/overview?companyId=' + two.id, client.token, 403);
  await get('dashboard/employees?employeeId=' + client.id, dev.token, 403);
  await get('companies', client.token, 403);
  await api('PUT', 'settings/users/' + client.id + '/projects', { projectIds: [outside.id] }, 409);
  const prefix = 'projects/' + p.id + '/',
    tracker = prefix + 'action-tracker',
    vault = prefix + 'passwords';
  const category = await post(prefix + 'password-categories', {
    name: 'Example',
    link: 'https://example.org/login',
  });
  const secret = randomUUID(),
    payload = { categoryId: category.id, password: secret, username: 'dummy' };
  await post(vault, { ...payload, forwardedTo: [] }, token, 400);
  await post(vault, { ...payload, accessGivenTo: [{ externalName: 'No' }] }, token, 400);
  const cred = await post(vault, { ...payload, accessGivenTo: [{ userId: client.id }] });
  const item = vault + '/' + cred.id,
    reveal = item + '/reveal/',
    issue = reveal + 'request-otp',
    verify = reveal + 'verify-otp';
  await post(issue, {}, token, 403);
  await post(item + '/reveal', { currentPassword: password }, token, 404);
  assert.equal((await get(vault, dev.token)).length, 0);
  await get(item, dev.token, 403);
  await api('PUT', item + '/access', { userIds: [dev.id] }, 403, client.token);
  await api('PUT', item + '/access', { userIds: [admin.id, client.id] });
  await post(issue, { email: dev.email }, token, 400);
  const issueCode = async (actor) => {
    const { challengeId } = await post(issue, {}, actor, 200);
    return { challengeId, otp: sent.at(-1).text.match(/\b\d{6}\b/)[0] };
  };
  const recipients = await get(item + '/access');
  assert.equal(recipients.accessGivenTo.length, 2);
  assert.equal(recipients.username, undefined);
  const code = await issueCode(token);
  assert.equal(sent.at(-1).to, admin.email);
  await post(reveal + 'resend-otp', { challengeId: code.challengeId }, token, 429);
  await post(verify, code, await login(admin.email), 400);
  await post(verify, { ...code, otp: code.otp === '000000' ? '000001' : '000000' }, token, 400);
  assert.equal(
    (await m.findOneByOrFail('PasswordChallenge', { id: code.challengeId })).attempts,
    1,
  );
  assert.equal((await post(verify, code, token, 200)).password, secret);
  await post(verify, code, token, 409);
  const race = async (url, body, actor = token) =>
    Promise.all(
      [0, 1].map(
        async () =>
          (
            await fetch(root + url, {
              method: 'POST',
              headers: {
                Authorization: 'Bearer ' + actor,
                'Content-Type': 'application/json',
                'X-Forwarded-Proto': 'https',
              },
              body: JSON.stringify(body),
            })
          ).status,
      ),
    );
  if (!db) assert.deepEqual((await race(verify, await issueCode(token))).sort(), [200, 409]);
  const expired = await issueCode(token);
  await m.update('PasswordChallenge', expired.challengeId, {
    expiresAt: new Date(0),
    resendAt: new Date(0),
  });
  await post(verify, expired, token, 400);
  const resend = await issueCode(token);
  await m.update('PasswordChallenge', resend.challengeId, { resendAt: new Date(0) });
  const fresh = await post(reveal + 'resend-otp', { challengeId: resend.challengeId }, token, 200);
  await post(verify, resend, token, 400);
  const wrong = sent.at(-1).text.includes('000000') ? '000001' : '000000';
  for (let i = 1; i <= 5; i++)
    await post(verify, { challengeId: fresh.challengeId, otp: wrong }, token, i === 5 ? 429 : 400);
  await m.update('PasswordChallenge', fresh.challengeId, {
    expiresAt: new Date(0),
    resendAt: new Date(0),
  });
  const transport = mail.transport;
  mail.transport = null;
  await post(issue, {}, token, 503);
  mail.transport = transport;
  const replace = await issueCode(token);
  await api('PATCH', item + '/password', { currentPassword: password, newPassword: randomUUID() });
  await post(verify, replace, token, 400);

  const pending = await issueCode(client.token);
  await api('PUT', item + '/access', { userIds: [admin.id] });
  await post(verify, pending, client.token, 403);
  await get(item + '/history', client.token, 403);
  const logs = await get('email-logs');
  assert.ok(logs.every((row) => !('otp' in row) && !('digest' in row) && !('body' in row)));
  await post('email-logs/' + logs[0].id + '/retry', {}, token, 409);
  for (const key of await get('email-templates'))
    assert.ok((await get('email-templates/' + key)).html.includes('<main'));
  await get('email-logs', dev.token, 403);
  const { settings } = require('../src/config/env');
  const { notify } = require('../src/services/notification.service');
  const action = await post(tracker, { action: 'Test' }, client.token),
    actionPath = tracker + '/' + action.id;
  await api('PATCH', actionPath + '/assign', {
    assignedTo: dev.id,
    priority: 'HIGH',
    dueDate: '2099-12-01',
    estimatedHours: 2,
  });
  const before = sent.length;
  await notify('action-assigned', p.id, action.id, dev.id);
  assert.equal(sent.length, before);
  Object.assign(settings, {
    EMAIL_NOTIFICATIONS_ENABLED: 'true',
    EMAIL_ACTION_ASSIGNMENT_ENABLED: 'true',
  });
  await notify('action-assigned', p.id, action.id, dev.id);
  assert.equal(sent.length, before + 1);
  await notify('action-assigned', p.id, action.id, dev.id);
  assert.equal(sent.length, before + 1);
  mail.transport = null;
  await notify('action-reassigned', p.id, action.id, dev.id);
  mail.transport = transport;
  const failed = (await get('email-logs')).find((row) => row.templateKey === 'action-reassigned');
  assert.equal(failed.status, 'FAILED');
  await post('email-logs/' + failed.id + '/retry', {}, token, 200);
  assert.equal(sent.length, before + 2);
  await post('email-logs/' + failed.id + '/retry', {}, token, 409);
  settings.EMAIL_NOTIFICATIONS_ENABLED = 'false';
  const work = actionPath + '/work-logs',
    entry = { workDate: '2025-01-01', hours: 1.25, description: 'private' };
  for (const hours of [0, -1, 1.001, 25]) await post(work, { ...entry, hours }, dev.token, 422);
  if (!db)
    assert.deepEqual(
      (await race(work, { ...entry, workDate: '2024-01-01', hours: 15 }, dev.token)).sort(),
      [201, 409],
    );
  if (!db)
    await api('DELETE', work + '/' + (await get(work, dev.token))[0].id, undefined, 200, dev.token);
  const log = await post(work, entry, dev.token);
  await post(work, { ...entry, hours: 23 }, dev.token, 409);
  await get(work, client.token, 403);
  await post(work, entry, client.token, 403);
  const extra = await post(work, entry, dev.token);
  assert.equal((await get(tracker + '/work-summary', client.token)).overrunHours, 0.5);
  await api('PATCH', work + '/' + extra.id, { hours: 0.25 }, 200, dev.token);
  assert.equal((await get(tracker + '/work-summary')).remainingHours, 0.5);
  await api('DELETE', work + '/' + extra.id, undefined, 200, dev.token);
  assert.equal((await get(work, dev.token))[0].id, log.id);
  const input = {
    module: 'ACTION_TRACKER',
    projectId: p.id,
    resourceId: action.id,
    requestType: 'REVIEW',
  };
  const approval = await post('approvals', input, dev.token);
  await post('approvals', input, dev.token, 409);
  const route = 'approvals/' + approval.id;
  await api('PATCH', route + '/approve', {}, 403, dev.token);
  await api('PATCH', route + '/approve', {});
  await api('PATCH', route + '/reject', { remarks: 'No' }, 409);
  assert.equal((await get(route + '/history')).length, 2);
  assert.equal((await get(actionPath)).status, 'NOT_STARTED');
  const reject = await post('approvals', input, client.token);
  await api('PATCH', 'approvals/' + reject.id + '/reject', {}, 422);
  await api('PATCH', 'approvals/' + reject.id + '/reject', { remarks: 'Try again' });
  const withdrawn = await post('approvals', input, dev.token);
  await api('PATCH', 'approvals/' + withdrawn.id + '/withdraw', {}, 200, dev.token);
  const retask = await post(
    actionPath + '/retask-requests',
    { requestReason: 'Clarify', proposedChanges: { action: 'Updated' } },
    client.token,
  );
  assert.equal((await get('approvals?module=ACTION_RETASK')).length, 1);
  await api('PATCH', 'approvals/' + retask.id + '/approve', {});
  assert.equal((await get(actionPath)).action, 'Updated');
  const document = await m.save('DocumentFile', {
    name: 'test.txt',
    originalName: 'test.txt',
    normalizedName: 'test.txt',
    projectId: p.id,
    uploadedBy: admin.id,
    storageProvider: 'LOCAL',
    storageKey: randomUUID(),
    fileType: 'TEXT',
    mimeType: 'text/plain',
    extension: 'txt',
    fileSize: 5,
    checksum: '0'.repeat(64),
  });
  const doc = await post('approvals', {
    ...input,
    module: 'DOCUMENT_LIBRARY',
    resourceId: document.id,
  });
  if (db) await api('PATCH', 'approvals/' + doc.id + '/approve', {});
  else {
    const decisions = await Promise.all(
      ['approve', 'reject'].map(
        async (k) =>
          (
            await fetch(root + 'approvals/' + doc.id + '/' + k, {
              method: 'PATCH',
              headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
              body: JSON.stringify({ remarks: 'Reason' }),
            })
          ).status,
      ),
    );
    assert.deepEqual(decisions.sort(), [200, 409]);
  }
  const calendar = await post(prefix + 'content-calendar', {
    publishDate: '2025-03-01',
    publishTime: '12:00',
    format: 'STATIC',
    focus: 'Example',
    headline: 'Test',
  });
  const review = await post('approvals', {
    ...input,
    module: 'CONTENT_CALENDAR',
    resourceId: calendar.id,
  });
  await api('PATCH', prefix + 'content-calendar/' + calendar.id, { headline: 'Changed' });
  await api('PATCH', 'approvals/' + review.id + '/approve', {}, 409);
  await t.test('V8 calendar replacement and publication lifecycle', () =>
    require('./content-calendar-v8')({
      api,
      root,
      token,
      p,
      second,
      outside,
      m,
      calendar,
      review,
      db,
      dev,
    }),
  );
  for (const key of (await get('dashboard/configuration')).map((w) => w.key))
    await get('dashboard/' + key + '?companyId=' + companyId);
  for (const actor of [client.token, dev.token, token]) {
    const overview = await get('dashboard/overview?projectId=' + p.id, actor);
    assert.equal(overview.actions.workedHours, 1.25);
    assert.equal(overview.actions.estimatedHours, 2);
    assert.ok(!JSON.stringify(overview).includes('private'));
  }
  const ranged = await get('dashboard/overview?fromDate=2025-01-01&toDate=2025-01-31');
  assert.equal(ranged.actions.workedHours, 1.25);
  await get('dashboard/overview?fromDate=2025-01-01&toDate=2026-03-01', token, 400);
  const alt = await member('graphic_designer');
  await api('PATCH', actionPath + '/assign', {
    assignedTo: alt.id,
    priority: 'HIGH',
    dueDate: '2099-12-01',
    estimatedHours: 3,
  });
  const distribution = await get(tracker + '/employee-work-summary');
  assert.equal(distribution.find((x) => x.employeeId === dev.id).workedHours, 1.25);
  assert.equal(distribution.find((x) => x.employeeId === alt.id).workedHours, 0);
  assert.equal((await get('dashboard/overview', dev.token)).actions.workedHours, 1.25);
  for (const groupBy of ['DAY', 'WEEK', 'MONTH']) await get('dashboard/trends?groupBy=' + groupBy);
  assert.equal(
    (await get('dashboard/overview?projectId=' + second.id)).actions.completionPercentage,
    null,
  );
  await api('PUT', item + '/access', { userIds: [client.id] });
  await t.test('Re-upload requires system Super Admin even with calendar grants', async () => {
    await m.insert('Role', { seedKey: 'team_leader', name: 'Team Leader' });
    const leader = await member('team_leader');
    const path = prefix + 'content-calendar';
    for (const actor of [client, dev, alt, leader]) {
      for (const key of ['project.content_calendar.view', 'project.content_calendar.create']) {
        const permission = await m.findOneByOrFail('Permission', { key });
        await m.insert('RolePermission', { roleId: actor.roleId, permissionId: permission.id });
      }
      const options = await get(path + '/dropdowns', actor.token);
      assert.ok(
        options.canImportExcel && !options.canReuploadExcel && !options.canViewReuploadHistory,
      );
      for (const suffix of ['', '/preview'])
        await api('POST', path + '/excel/reupload' + suffix, undefined, 403, actor.token);
      await get(path + '/excel/reupload/history', actor.token, 403);
    }
    await api('POST', path + '/excel/reupload/preview', undefined, 401, '');
    await api(
      'POST',
      'projects/' + outside.id + '/content-calendar/excel/reupload/preview',
      undefined,
      403,
      client.token,
    );
    const inactive = await post('projects', { name: 'Inactive calendar', companyId });
    await api('PATCH', 'projects/' + inactive.id + '/status', { isActive: false });
    await api(
      'POST',
      'projects/' + inactive.id + '/content-calendar/excel/reupload/preview',
      undefined,
      409,
    );
  });
  const move = await issueCode(client.token);
  await api('PATCH', 'users/' + client.id + '/company', { companyId: two.id });
  assert.ok((await m.findOneByOrFail('PasswordChallenge', { id: move.challengeId })).invalidatedAt);
  await get('workspaces', client.token, 401);
  assert.equal((await get('workspaces', await login(client.email))).totalProjects, 1);
});
