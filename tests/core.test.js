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
  const isV7 = (i) => i.request.description.includes('Use an authorized bearer token.');
  const index = fs.readFileSync('docs/v7-api.md', 'utf8');
  const contracts = [...index.matchAll(/^\| \d+ \| (\w+) \| (\S+) \| .*?\((.+?\.md)\)/gm)];
  assert.equal(contracts.length, 66);
  const included = requests.filter(isV7);
  assert.equal(included.length, 66);
  for (const [, method, url, file] of contracts) {
    const item = included.find(
      (i) =>
        i.request.method === method &&
        i.request.url.split('?')[0] === '{{baseUrl}}' + url.replace(/:(\w+)/g, '{{$1}}'),
    );
    assert.ok(item, method + ' ' + url);
    const command = item.request.description
      .split('\n')
      .find((line) => line.startsWith('curl --request ' + method));
    assert.ok(command && fs.readFileSync('docs/' + file, 'utf8').includes(command));
    if (item.request.body) JSON.parse(item.request.body.raw);
  }
  assert.ok(
    !requests.some(
      (i) => i.request.url.endsWith('/reveal') || JSON.stringify(i).includes('forwardedTo'),
    ),
  );
  const legacy = requests.filter(
    (i) =>
      !isV7(i) ||
      (/^(Project Master|Password Management V7)/.test(i.request.description) &&
        !i.request.url.match(/\/access$|\/reveal\//)),
  );
  const paths = legacy.map(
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
      'POST /projects/:id/password-categories',
      'GET /projects/:id/password-categories',
      'GET /projects/:id/password-categories/{{passwordCategoryId}}',
      'PATCH /projects/:id/password-categories/{{passwordCategoryId}}',
      'DELETE /projects/:id/password-categories/{{passwordCategoryId}}',
      'PATCH /projects/:id/password-categories/{{passwordCategoryId}}/status',
      'GET /projects/:id/password-categories/dropdown',
      'GET /projects/:id/password-categories/{{passwordCategoryId}}/usage',
      'POST /projects/:id/password-categories',
      'GET /projects/:id/password-categories',
      'GET /projects/:id/password-categories',
      'PATCH /projects/:id/password-categories/{{passwordCategoryId}}',
      'PATCH /projects/:id/password-categories/{{passwordCategoryId}}',
      'PATCH /projects/:id/passwords/{{passwordId}}',
      'POST /projects/:id/passwords',
      'GET /projects/:id/passwords',
      'GET /projects/:id/passwords/{{passwordId}}',
      'PATCH /projects/:id/passwords/{{passwordId}}',
      'DELETE /projects/:id/passwords/{{passwordId}}',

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
      // V8 has distinct Drive Location and published editing examples and two file previews.
      'PATCH /projects/:id/content-calendar/{{contentId}}',
      'PATCH /projects/:id/content-calendar/{{contentId}}',
      'POST /projects/:id/content-calendar/excel/preview',
      'POST /projects/:id/content-calendar/excel/reupload/preview',
      'POST /projects/:id/content-calendar/excel/reupload',
      'GET /projects/:id/content-calendar/excel/reupload/history',
      'GET /projects/:id/content-calendar/excel/reupload/history/{{reuploadId}}',
    ],
  );
  for (const item of requests.filter((i) =>
    /password-categories|passwords|password-audit-logs/.test(i.request.url),
  )) {
    const cmd = item.request.description.split('\n').find((x) => x.startsWith('curl '));
    assert.ok(
      cmd &&
        fs
          .readFileSync(
            item.request.url.includes('password-categories')
              ? 'docs/password-category-curl.md'
              : 'docs/password-management-curl.md',
            'utf8',
          )
          .includes(cmd),
    );
  }
  const categoryRoot = '/projects/:id/task-categories';
  const categoryId = categoryRoot + '/{{taskCategoryId}}';
  expected.push(
    'POST ' + categoryRoot,
    'POST ' + categoryRoot,
    ...Array(4).fill('GET ' + categoryRoot),
    'GET ' + categoryRoot + '/dropdown',
    'GET ' + categoryId,
    'PATCH ' + categoryId,
    ...Array(2).fill('PATCH ' + categoryId + '/status'),
    'GET ' + categoryId + '/usage',
    ...Array(2).fill('DELETE ' + categoryId),
  );
  const tracker = paths.filter((p) => p.includes('/action-tracker'));
  const routes = fs.readFileSync('src/routes/action-tracker.routes.ts', 'utf8');
  const curl = fs.readFileSync('docs/action-tracker-curl.md', 'utf8');
  const declared = [...routes.matchAll(/router\.(get|put|post|patch|delete)\(\s*'([^']+)'/g)].map(
    ([, method, path]) =>
      method.toUpperCase() +
      ' /projects/:id/action-tracker' +
      (path === '/'
        ? ''
        : path.replace(':requestId', '{{retaskRequestId}}').replace(':id', '{{actionId}}')),
  );
  assert.equal(declared.length, 32);
  declared.push(
    'GET /projects/:id/action-tracker/work-summary',
    'GET /projects/:id/action-tracker/employee-work-summary',
    'GET /dashboard/action-tracker',
  );
  assert.deepEqual([...new Set(tracker)].sort(), declared.sort());
  for (const item of legacy.filter((i) => i.request.url.includes('/action-tracker'))) {
    const command = item.request.description.split('\n').find((s) => s.startsWith('curl '));
    assert.ok(command && curl.includes(command));
    const suffix = item.request.url
      .split('/action-tracker')[1]
      .split('?')[0]
      .replace('{{actionId}}', '$ACTION_ID')
      .replace('{{retaskRequestId}}', '$REQUEST_ID');
    assert.ok(
      item.request.url.includes('/dashboard/action-tracker')
        ? command.startsWith('curl --request GET "$BASE_URL/dashboard/action-tracker?')
        : command.startsWith('curl --request ' + item.request.method + ' "$TRACKER_URL' + suffix),
    );
  }
  assert.deepEqual(
    paths.filter((p) => !p.includes('/document-library') && !p.includes('/action-tracker')).sort(),
    expected.sort(),
  );
  for (const i of requests) {
    assert.ok(i.request.description && i.response.length);
    for (const r of i.response) {
      if (r.body === '')
        assert.match(
          r.header[0].value,
          /^application\/(pdf|zip|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)$/,
        );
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
