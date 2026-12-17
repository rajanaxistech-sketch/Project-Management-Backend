const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
require('ts-node/register/transpile-only');
const { create, list } = require('../src/validators/user.validator');
const { paginate } = require('../src/utils/pagination');
const { randomToken, digest } = require('../src/utils/token');
test('reject invalid sort fields and unbounded pagination', () => {
  assert.equal(list.safeParse({ sortBy: 'password' }).success, false);
  assert.equal(list.safeParse({ limit: 101 }).success, false);
  assert.equal(list.parse({ isActive: 'false' }).isActive, false);
  assert.equal(paginate(1, 10, 45).totalPages, 5);
});
test('normalize email and enforce bcrypt byte limit', () => {
  const input = {
    name: ' Member ',
    roleId: crypto.randomUUID(),
    email: 'MEMBER@example.com',
    password: 'a'.repeat(72),
  };
  assert.equal(create.parse(input).email, 'member@example.com');
  assert.equal(create.safeParse({ ...input, password: 'a'.repeat(73) }).success, false);
});
test('reset tokens are unique and stored as digests', () => {
  const token = randomToken();
  assert.notEqual(token, randomToken());
  assert.notEqual(token, digest(token));
});
test('Postman covers the approved endpoints and both profiles', () => {
  const flatten = (items) => items.flatMap((i) => (i.item ? flatten(i.item) : [i]));
  const requests = flatten(require('../postman/collection.json').item);
  const paths = requests.map(
    ({ request: r }) =>
      r.method +
      ' ' +
      r.url
        .split('?')[0]
        .replace('{{baseUrl}}', '')
        .replace(/{{(role|user|project)Id}}/g, ':id'),
  );
  const plan = fs.readFileSync(path.resolve('IMPLEMENTATION_PLAN.md'), 'utf8');
  const expected = [...plan.matchAll(/^\| (GET|POST|PATCH|PUT|DELETE) \| (\S+) \|/gm)].map(
    (m) => m[1] + ' ' + m[2],
  );
  assert.equal(expected.length, 46);
  expected.push(
    ...[
      'POST /password-categories',
      'GET /password-categories',
      'GET /password-categories/{{passwordCategoryId}}',
      'PATCH /password-categories/{{passwordCategoryId}}',
      'DELETE /password-categories/{{passwordCategoryId}}',
      'PATCH /password-categories/{{passwordCategoryId}}/status',
      'GET /password-categories/dropdown',
      'GET /password-categories/{{passwordCategoryId}}/usage',
      'POST /projects/:id/passwords',
      'GET /projects/:id/passwords',
      'GET /projects/:id/passwords/{{passwordId}}',
      'PATCH /projects/:id/passwords/{{passwordId}}',
      'DELETE /projects/:id/passwords/{{passwordId}}',
      'POST /projects/:id/passwords/{{passwordId}}/reveal',
      'PATCH /projects/:id/passwords/{{passwordId}}/password',
      'PATCH /projects/:id/passwords/{{passwordId}}/status',
      'GET /projects/:id/passwords/{{passwordId}}/history',
      'GET /projects/:id/users/dropdown',
      'GET /projects/:id/password-audit-logs',
    ],
  );
  expected.push(
    ...[
      'POST /projects/:id/content-calendar',
      'GET /projects/:id/content-calendar',
      'GET /projects/:id/content-calendar/{{contentId}}',
      'PATCH /projects/:id/content-calendar/{{contentId}}',
      'DELETE /projects/:id/content-calendar/{{contentId}}',
      'PATCH /projects/:id/content-calendar/{{contentId}}/status',
      'PATCH /projects/:id/content-calendar/{{contentId}}/reschedule',
      'GET /projects/:id/content-calendar/calendar',
      'GET /projects/:id/content-calendar/summary',
      'GET /projects/:id/content-calendar/dropdowns',
      'PATCH /projects/:id/content-calendar/bulk/status',
      'DELETE /projects/:id/content-calendar/bulk/delete',
      'GET /projects/:id/content-calendar/excel/template',
      'POST /projects/:id/content-calendar/excel/preview',
      'POST /projects/:id/content-calendar/excel/import',
      'POST /projects/:id/content-calendar/excel/import',
      'GET /projects/:id/content-calendar/excel/export',
    ],
  );
  expected.push(
    ...[
      'GET /projects/:id/action-tracker/settings',
      'PUT /projects/:id/action-tracker/settings',
      'POST /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker/{{actionId}}',
      'PATCH /projects/:id/action-tracker/{{actionId}}',
      'DELETE /projects/:id/action-tracker/{{actionId}}',
      'PATCH /projects/:id/action-tracker/{{actionId}}/status',
      'PATCH /projects/:id/action-tracker/{{actionId}}/assign',
      'PATCH /projects/:id/action-tracker/{{actionId}}/due-date',
      'POST /projects/:id/action-tracker/{{actionId}}/updates',
      'GET /projects/:id/action-tracker/{{actionId}}/updates',
      'GET /projects/:id/action-tracker/summary',
      'GET /projects/:id/action-tracker/dropdowns',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker',
      'GET /projects/:id/action-tracker/excel/template',
      'POST /projects/:id/action-tracker/excel/preview',
      'POST /projects/:id/action-tracker/excel/import',
      'POST /projects/:id/action-tracker/excel/import',
      'GET /projects/:id/action-tracker/excel/export',
      'PATCH /projects/:id/action-tracker/bulk/status',
      'PATCH /projects/:id/action-tracker/bulk/assign',
      'DELETE /projects/:id/action-tracker/bulk/delete',
    ],
  );
  assert.deepEqual(paths.filter((p) => !p.includes('/document-library')).sort(), expected.sort());
  for (const i of requests) {
    assert.ok(i.request.description && i.response.length);
    for (const r of i.response) {
      if (r.body === '') assert.match(r.header[0].value, /^application\/(pdf|zip)$/);
      else JSON.parse(r.body);
    }
    new (require('node:vm').Script)(i.event[0].script.exec.join('\n'));
  }
  for (const env of ['local', 'stage']) {
    const vars = require('../postman/' + env + '.environment.json').values;
    for (const key of ['token', 'accessToken', 'password', 'memberPassword'])
      assert.equal(vars.find((v) => v.key === key).value, '');
  }
});
test('stage fails closed when missing, even with a local profile', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-env-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cwd, 'env'));
  fs.writeFileSync(path.join(cwd, 'env/.env.local'), 'DB_HOST=localhost');
  const run = (selector) => {
    fs.writeFileSync(path.join(cwd, '.env'), 'APP_ENV=' + selector);
    return spawnSync(
      process.execPath,
      ['-r', require.resolve('ts-node/register/transpile-only'), path.resolve('src/config/env.ts')],
      {
        cwd,
        env: { ...process.env, TS_NODE_PROJECT: path.resolve('tsconfig.json') },
        encoding: 'utf8',
      },
    );
  };
  assert.match(run('stage').stderr, /Cannot read env\/.env.stage/);
  assert.match(run('bad').stderr, /APP_ENV/);
});
