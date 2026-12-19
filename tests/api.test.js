const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { parse } = require('dotenv');
const paths = require('node:path');
const dir = process.env.PMS_TEST_DIR;

test('SQL Server account lifecycle and mail rendering', { skip: !dir }, async (t) => {
  const root = process.cwd();
  const config = parse(readFileSync(paths.join(dir, 'env/.env.local')));
  assert.equal(parse(readFileSync(paths.join(dir, '.env'))).APP_ENV, 'local');
  assert.equal(config.LOCAL_DB_HOST, '127.0.0.1');
  assert.match(config.LOCAL_DB_NAME, /_test$/);
  assert.ok(config.ADMIN_PASSWORD);
  process.chdir(dir);
  t.after(() => process.chdir(root));
  const { source } = require('../dist/database/data-source');
  const mail = require('../dist/config/mail');
  const sent = [];
  // Capture mail in memory, including the reset link. Never contact SMTP.
  mail.transport = {
    sendMail: async (message) => {
      sent.push({ ...message, html: message.html.replaceAll('&#x3D;', '=') });
      return { messageId: 'mock' };
    },
  };
  const { app } = require('../dist/app');
  await source.initialize();
  let createdId;
  const server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  t.after(async () => {
    server.close();
    if (createdId) await source.getRepository('User').delete(createdId);
    await source.destroy();
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/';
  async function api(method, route, status, token, body) {
    const r = await fetch(base + route, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const json = await r.json();
    assert.equal(r.status, status, method + ' ' + route + ' ' + json.message);
    assert.equal(json.success, status < 400);
    assert.ok(!JSON.stringify(json).includes('"password":'));
    return json;
  }
  const random = () => randomBytes(16).toString('hex');
  const login = async (email, password) =>
    (await api('POST', 'auth/login', 200, null, { email, password })).data.token;
  await api('GET', 'health', 200);
  await api('GET', 'users', 401);
  await api('POST', 'auth/login', 400, null, {});
  await api('POST', 'auth/login', 401, null, { email: config.ADMIN_EMAIL, password: random() });
  const service = require('../dist/services/email.service');
  await service.sendEmail({
    template: 'project-invitation',
    to: 'test@example.com',
    subject: 'Invite',
    context: { inviter: 'Test', projectName: 'Demo', invitationUrl: 'https://example.com' },
    attachments: [{ filename: 'demo.txt', content: Buffer.from('test') }],
  });
  assert.ok(sent[0].html.includes('Join Demo'));
  assert.equal(sent[0].attachments[0].filename, 'demo.txt');
  let admin = await login(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
  const me = (await api('GET', 'auth/me', 200, admin)).data;
  assert.equal(me.tokenVersion, undefined);
  await api('PATCH', 'users/' + me.id + '/status', 403, admin, { isActive: false });
  const roleId = (await api('GET', 'roles', 200, admin)).data.find((r) => r.name === 'MEMBER').id;
  const email = random() + '@example.com',
    password = random(),
    newPassword = random();
  const input = { name: 'Member <test>', email, password, roleId };
  const user = (await api('POST', 'users', 201, admin, input)).data;
  createdId = user.id;
  await api('POST', 'users', 409, admin, input);
  const route = 'users/' + user.id;
  await api('GET', route, 200, admin);
  await api('PATCH', route, 200, admin, { name: 'Updated' });
  const page = await api(
    'GET',
    'users?role=MEMBER&limit=1&isActive=true&sortBy=name&search=' + email,
    200,
    admin,
  );
  assert.equal(page.pagination.total, 1);
  assert.equal(page.data[0].name, 'Updated');
  await api('GET', 'users?sortBy=invalid', 400, admin);
  const member = await login(email, password);
  await api('GET', 'roles', 403, member);
  await api('PATCH', 'auth/change-password', 200, member, {
    currentPassword: password,
    newPassword,
  });
  await api('GET', 'auth/me', 401, member);
  const second = await login(email, newPassword);
  const known = await api('POST', 'auth/forgot-password', 200, null, { email });
  const unknown = await api('POST', 'auth/forgot-password', 200, null, {
    email: 'unknown@example.com',
  });
  assert.deepEqual(known, unknown);
  for (let i = 0; i < 100 && !sent.some((m) => m.html.includes('token=')); i++)
    await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(sent.some((m) => m.html.includes('&lt;test&gt;')));
  const token = sent.find((m) => m.html.includes('token=')).html.match(/token=([a-f0-9]{64})/)[1];
  const reset = { token, newPassword: password };
  const repo = source.getRepository('PasswordReset');
  const tokenHash = require('../dist/utils/token').digest(token);
  await repo.update({ tokenHash }, { expiresAt: new Date(0) });
  await api('POST', 'auth/reset-password', 400, null, reset);
  await repo.update({ tokenHash }, { expiresAt: new Date(Date.now() + 60000) });
  await api('POST', 'auth/reset-password', 200, null, reset);
  await api('POST', 'auth/reset-password', 400, null, reset);
  await api('GET', 'auth/me', 401, second);
  const third = await login(email, password);
  await api('PATCH', route + '/status', 200, admin, { isActive: false });
  await api('GET', 'auth/me', 401, third);
  await t.test('Settings, scoped projects and live grants', async (settings) => {
    const roles = 'settings/roles',
      users = 'settings/users';
    const get = async (path, token = admin, status = 200) =>
      (await api('GET', path, status, token)).data;
    const patch = (path, body, status = 200, token = admin) =>
      api('PATCH', path, status, token, body);
    const put = (path, body, status = 200, token = admin) => api('PUT', path, status, token, body);
    const name = 'Audit ' + random();
    const { data: r } = await api('POST', roles, 201, admin, { name });
    const role = roles + '/' + r.id;
    await api('POST', roles, 409, admin, { name: ' ' + name.toUpperCase() + ' ' });
    await patch(role, { description: 'Reports' });
    await patch(roles + '/' + me.role.id + '/status', { isActive: false }, 403);
    await api('DELETE', roles + '/' + me.role.id, 403, admin);
    await api('DELETE', users + '/' + me.id, 403, admin);
    await put(users + '/' + me.id + '/role', { roleId: r.id }, 403);
    await get(roles + '/dropdown');
    await get('settings/permissions');
    const projects = await get('settings/projects/dropdown');
    assert.equal(projects.length, 2);
    const ids = projects.map((p) => p.id);
    const body = {
      firstName: 'Test',
      lastName: 'Reviewer',
      mobileNumber: '+919876543210',
      email: random() + '@example.com',
      password: random(),
      roleId: r.id,
      projectIds: ids,
    };
    await api('POST', users, 400, admin, { ...body, projectIds: [crypto.randomUUID()] });
    const { data: user } = await api('POST', users, 201, admin, body);
    const path = users + '/' + user.id;
    const account = () => login(body.email, body.password);
    await api('POST', users, 409, admin, { ...body, email: body.email.toUpperCase() });
    await api('DELETE', role, 409, admin);
    assert.equal((await get(role)).userCount, 1);
    assert.equal(
      (await get(roles + '?sortBy=userCount&search=' + encodeURIComponent(name)))[0].userCount,
      1,
    );
    assert.equal(
      (await get(users + '?limit=1&isActive=true&roleId=' + r.id + '&projectId=' + ids[0]))[0].id,
      user.id,
    );
    await patch(path, { firstName: 'Changed' });
    await get(users + '/dropdown');
    const token = await account();
    await get(roles, token, 403);
    await get('settings/projects/dropdown', token, 403);
    await patch('auth/me', { roleId: me.role.id }, 400, token);
    await patch('auth/me', { mobileNumber: null }, 200, token);
    assert.equal((await get('me/projects', token)).length, 2);
    await put(path + '/projects', { projectIds: [ids[0]] });
    assert.deepEqual(
      (await get('me/projects', token)).map((p) => p.id),
      [ids[0]],
    );
    await put(path + '/projects', { projectIds: [] }, 403, token);
    await put(role + '/permissions', { permissionKeys: ['settings.users.assign_project'] }, 403);
    const permissionKeys = [
      'settings.roles.view',
      'settings.users.view',
      'settings.roles.manage_permissions',
      'settings.users.assign_role',
    ];
    await put(role + '/permissions', { permissionKeys });

    const { execFile } = require('node:child_process');
    const seed = () =>
      require('node:util').promisify(execFile)(
        process.execPath,
        [paths.resolve(__dirname, '../dist/database/seeders/index.js')],
        { cwd: process.cwd(), windowsHide: true },
      );
    await settings.test('Project Master SQL Server lifecycle', async () => {
      await require('./project-api')({
        api,
        admin,
        token,
        role,
        path,
        me,
        source,
        seed,
        ids,
        base,
      });
    });
    await settings.test('Password management SQL Server lifecycle', async (ctx) => {
      const logs = [];
      for (const method of ['log', 'warn', 'error'])
        ctx.mock.method(console, method, (...args) => logs.push(args));
      try {
        await require('./password-api')({
          api,
          admin,
          token,
          role,
          path,
          me,
          source,
          seed,
          ids,
          base,
          currentPassword: config.ADMIN_PASSWORD,
          user,
          logs,
          sent,
        });
        assert.ok(!JSON.stringify(logs).includes(config.ADMIN_PASSWORD));
      } finally {
        await put(role + '/permissions', { permissionKeys });
      }
    });
    await settings.test('Action Tracker SQL Server, RBAC and XLSX lifecycle', async () => {
      try {
        await require('./action-tracker-api')({
          password: config.ADMIN_PASSWORD,
          api,
          base,
          admin,
          me,
          source,
          token,
          role,
          path,
          user,
          createdId,
        });
      } finally {
        await put(role + '/permissions', { permissionKeys });
        await put(path + '/projects', { projectIds: [ids[0]] });
      }
    });
    await settings.test('Content Calendar SQL Server, RBAC and XLSX lifecycle', async () => {
      try {
        await require('./content-calendar-api')({
          api,
          base,
          admin,
          me,
          source,
          token,
          role,
          path,
          ids,
        });
      } finally {
        await put(role + '/permissions', { permissionKeys });
        await put(path + '/projects', { projectIds: [ids[0]] });
      }
    });
    for (const result of await Promise.all([seed(), seed()])) {
      assert.match(
        result.stdout.replace(/\s+/g, ' '),
        /roles: 0, catalog: 0, projects: 0, administrators: 0, settings: 0/,
      );
    }
    assert.equal((await get(role + '/permissions')).length, 4);
    const target = (await api('POST', roles, 201, admin, { name: 'Peer ' + random() })).data;
    await put(
      roles + '/' + target.id + '/permissions',
      { permissionKeys: ['settings.roles.delete'] },
      403,
      token,
    );
    await api('DELETE', roles + '/' + target.id, 200, admin);
    await put('settings/users/' + createdId + '/role', { roleId: me.role.id }, 403, token);
    await put('settings/users/' + createdId + '/projects', { projectIds: [ids[1]] });
    await get('settings/users/' + createdId, token, 404);
    await put('settings/users/' + createdId + '/role', { roleId: r.id }, 403, token);
    await put('settings/users/' + createdId + '/projects', { projectIds: [] });
    await put('settings/users/' + createdId + '/role', { roleId: r.id });
    await put('settings/users/' + createdId + '/role', { roleId });

    assert.equal((await get('settings/permissions/menus', token))[0].children.length, 2);
    await get(roles, token);
    await get(users + '?projectId=' + ids[1], token, 403);
    await get(users + '?projectId=' + ids[0], token);
    await put(role + '/permissions', { permissionKeys: [] }, 403, token);
    await put(path + '/role', { roleId: me.role.id }, 403, token);
    await put(role + '/permissions', { permissionKeys: [] });
    await get(roles, token, 403);
    assert.deepEqual(await get('settings/permissions/me', token), []);
    assert.deepEqual(await get('settings/permissions/menus', token), []);
    await put(path + '/projects', { projectIds: [] });
    assert.deepEqual(await get('me/projects', token), []);
    await patch(role + '/status', { isActive: false });
    await get('auth/me', token, 401);
    await put(path + '/role', { roleId: r.id }, 400);
    await patch(role + '/status', { isActive: true });
    await get('auth/me', token, 401);
    const before = await account();
    await patch(path + '/status', { isActive: false });
    await get('auth/me', before, 401);
    await patch(path + '/status', { isActive: true });
    const resetSession = await account();
    body.password = random();
    await patch(path + '/reset-password', { newPassword: body.password });
    await get('auth/me', resetSession, 401);
    const finalSession = await account();
    await api('DELETE', path, 200, admin);
    await get('auth/me', finalSession, 401);
    await get(path, admin, 404);
    await api('DELETE', role, 200, admin);
    await get(role, admin, 404);
  });
  await t.test('Super Admin creation and concurrent deactivation are forbidden', async () => {
    await api('POST', 'settings/users', 403, admin, {
      firstName: 'Temporary',
      email: random() + '@example.com',
      password: random(),
      roleId: me.role.id,
    });
    await Promise.all(
      [1, 2].map(() =>
        api('PATCH', 'settings/users/' + me.id + '/status', 403, admin, { isActive: false }),
      ),
    );
    await api('GET', 'auth/me', 200, admin);
  });
  await api('POST', 'auth/logout', 200, admin);
  await api('GET', 'auth/me', 401, admin);
});
