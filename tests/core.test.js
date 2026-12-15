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
test('Postman has 13 distinct requests and both profiles', () => {
  const requests = require('../postman/collection.json').item.flatMap((f) => f.item);
  assert.equal(new Set(requests.map((i) => i.request.method + i.request.url)).size, 13);
  for (const env of ['local', 'stage']) {
    const vars = require('../postman/' + env + '.environment.json').values;
    assert.equal(vars.find((v) => v.key === 'token').value, '');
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
