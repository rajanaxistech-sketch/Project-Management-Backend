const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { parse } = require('dotenv');
const path = require('node:path');
const dir = process.env.PMS_TEST_DIR;

test('PostgreSQL account lifecycle and mail rendering', { skip: !dir }, async (t) => {
  const root = process.cwd();
  const config = parse(readFileSync(path.join(dir, 'env/.env.local')));
  assert.equal(parse(readFileSync(path.join(dir, '.env'))).APP_ENV, 'local');
  assert.equal(config.DB_HOST, '127.0.0.1');
  assert.match(config.DB_NAME, /_test$/);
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
  const admin = await login(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
  const me = (await api('GET', 'auth/me', 200, admin)).data;
  assert.equal(me.tokenVersion, undefined);
  await api('PATCH', 'users/' + me.id + '/status', 409, admin, { isActive: false });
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
  await api('POST', 'auth/logout', 200, admin);
  await api('GET', 'auth/me', 401, admin);
});
