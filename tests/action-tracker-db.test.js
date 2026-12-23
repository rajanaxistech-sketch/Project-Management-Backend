const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

require('ts-node/register/transpile-only');
test('Action Tracker V5 migration and HTTP lifecycle', async (t) => {
  const cwd = process.cwd(),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-test-'));

  const db = process.env.V9_PG_PORT ? null : new PGlite();
  t.after(async () => {
    process.chdir(cwd);
    await db?.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  });
  process.chdir(temp);
  fs.mkdirSync('env');
  fs.writeFileSync('.env', 'APP_ENV=stage');
  const password = randomUUID();
  fs.writeFileSync(
    'env/.env.stage',
    `INITIAL_COMPANY_NAME=Fixture
DB_HOST=127.0.0.1
DB_PORT=${process.env.V9_PG_PORT || 5432}
DB_NAME=pms_v9_test
DB_USERNAME=test
DB_PASSWORD=${process.env.V9_PG_SECRET || 'test'}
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
  const last = source.migrations.find((x) => x.constructor.name.startsWith('TrackerV5'));
  const later = source.migrations.filter(
    (x) =>
      x === last ||
      x.constructor.name.startsWith('TaskCategoryV9') ||
      x.constructor.name.startsWith('TaskCategoryDefaultSeeder') ||
      x.constructor.name.startsWith('WorkspaceV7'),
  );
  source.migrations = source.migrations.filter((x) => !later.includes(x));
  await source.runMigrations();
  const m = source.manager;
  await require('../src/database/seeders/role.seeder').seedRoles(m);
  const admin = { id: randomUUID(), email: 'admin@example.com' },
    pid = randomUUID();
  await m.query(
    `INSERT INTO users(id,name,first_name,email,password,role_id) SELECT $1,'Admin','Admin','admin@example.com',$2,id FROM roles WHERE system_key='super_admin'`,
    [admin.id, await require('bcrypt').hash(password, 4)],
  );
  await m.query(`INSERT INTO projects(id,name,"key") VALUES ($1,'Healtheria','healtheria')`, [pid]);
  const server = require('../src/app').app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port + '/api/v1';

  const legacy = randomUUID();
  await m.query(
    "INSERT INTO action_tracker_items(id,project_id,created_by,reference_no,action,person,owner_id,due_date,date_raised,priority,identity_hash) VALUES ($1,$2,$3,'ACT-0001','Legacy','Contact',$3,'2021-01-01','2020-01-01','LOW','old')",
    [legacy, pid, admin.id],
  );
  await m.query(
    "INSERT INTO action_tracker_updates(action_id,created_by,notes) VALUES($1,$2,'Private')",
    [legacy, admin.id],
  );
  source.migrations.push(...later);
  await source.runMigrations();
  await source.undoLastMigration();
  assert.equal(
    (await m.query('SELECT reference_no FROM action_tracker_items'))[0].reference_no,
    'ACT-0001',
  );
  await source.runMigrations();
  const seed = require('../src/database/seeders/permission.seeder').seedPermissions;
  await seed(m);
  assert.equal(await seed(m), 0);
  await require('../src/database/seeders/project.seeder').seedProjects(m, admin.id);
  const old = await m.findOneByOrFail('ActionTrackerItem', { id: legacy });
  assert.equal(old.taskCategoryId, null);
  assert.equal(old.referenceNo, 'ACT-0001');
  assert.equal(old.person, 'Contact');
  assert.equal(old.ownerId, admin.id);
  assert.equal(old.firstAssignedAt, null);
  assert.equal(old.estimatedHours, null);
  assert.ok(old.legacyAssigned);
  assert.equal(
    (await m.findOneByOrFail('ActionTrackerUpdate', { actionId: legacy })).visibility,
    'INTERNAL',
  );
  const login = async (email) =>
    (
      await (
        await fetch(root + '/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        })
      ).json()
    ).data.token;
  await require('./action-tracker-api')({
    base: root + '/',
    source,
    admin: await login(admin.email),
    password,
  });
});
