const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

require('ts-node/register/transpile-only');
test('V6 legacy migration, rollback, integrity and AES-GCM', async (t) => {
  process.env.INITIAL_COMPANY_NAME = 'Fixture';
  const sqlDir = process.env.PMS_V6_TEST_DIR;
  process.env.PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION = 'v1';
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = require('node:crypto')
    .randomBytes(32)
    .toString('base64');
  const cwd = process.cwd(),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-test-'));

  const nativePort = process.env.PMS_V6_PG_PORT;
  const db = sqlDir || nativePort ? null : new PGlite();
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
    `DB_HOST=127.0.0.1
DB_PORT=${nativePort || 5432}
DB_NAME=pms_v6_test
DB_USERNAME=test
DB_PASSWORD=${process.env.PMS_V6_PG_SECRET || 'test'}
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
  if (sqlDir) {
    process.chdir(sqlDir);
    const profile = require('dotenv').parse(fs.readFileSync('env/.env.local'));
    assert.equal(profile.LOCAL_DB_HOST, '127.0.0.1');
    assert.match(profile.LOCAL_DB_NAME, /^pms_[a-f0-9]+_test$/);
    assert.equal(require('dotenv').parse(fs.readFileSync('.env')).APP_ENV, 'local');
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

  await source.initialize();
  t.after(() => source.destroy());

  const m = source.manager;
  const v6 = source.migrations.find((x) => x.constructor.name.startsWith('PasswordCategoryV6'));
  assert.ok(v6);
  const v7 = source.migrations.find((x) => x.constructor.name.startsWith('WorkspaceV7'));
  const v9 = source.migrations.find((x) => x.constructor.name.startsWith('TaskCategoryV9'));
  source.migrations = source.migrations.filter((x) => x !== v6 && x !== v7 && x !== v9);
  if (nativePort)
    assert.equal(
      (await m.query("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length,
      0,
    );
  if (sqlDir)
    assert.equal((await m.query('SELECT name FROM sys.tables WHERE is_ms_shipped=0')).length, 0);
  await source.runMigrations();
  const projects = await Promise.all(
    ['Healtheria', 'Cleopia Fragrances'].map((name) =>
      (async () => {
        const id = randomUUID();
        await m.query(
          'INSERT INTO projects(id,name,"key") VALUES (' + (sqlDir ? '@0,@1,@2' : '$1,$2,$3') + ')',
          [id, name, randomUUID()],
        );
        return { id, name };
      })(),
    ),
  );
  const [shared, single, unused] = [randomUUID(), randomUUID(), randomUUID()];
  const insert = async (table, values) => {
    const keys = Object.keys(values);
    await m.query(
      'INSERT INTO ' +
        table +
        ' (' +
        keys.join(',') +
        ') VALUES (' +
        keys.map((_, i) => (sqlDir ? '@' + i : '$' + (i + 1))).join(',') +
        ')',
      Object.values(values),
    );
  };
  for (const [id, name] of [
    [shared, 'Gmail'],
    [single, 'Solo'],
    [unused, 'Unused'],
  ])
    await insert('password_categories', { id, name });
  const {
    encryptCredential,
    decryptCredential,
  } = require('../src/services/password-encryption.service');
  const rows = [];
  for (const [i, category] of [shared, shared, single].entries()) {
    const id = randomUUID(),
      projectId = projects[i % 2].id;
    const secret = randomUUID();
    const sealed = await encryptCredential(m, { id, projectId }, secret);
    await insert('project_passwords', {
      id,
      category_id: category,
      project_id: projectId,
      username: 'demo' + i,
      password_updated_at: new Date(),
      encrypted_password: sealed.encryptedPassword,
      password_iv: sealed.passwordIv,
      password_auth_tag: sealed.passwordAuthTag,
      key_version: sealed.keyVersion,
      is_active: i === 0,
      deleted_at: i === 1 ? new Date() : null,
    });
    await insert('password_recipients', {
      password_id: id,
      external_name: 'Example',
      recipient_type: 'FORWARDED_TO',
    });
    await insert('password_audit_logs', {
      password_id: id,
      project_id: projectId,
      category_id: category,
      action: 'PASSWORD_CREATED',
      changed_fields: '[]',
    });
    rows.push({ id, projectId, secret, sealed });
  }
  await insert('password_audit_logs', {
    category_id: unused,
    action: 'CATEGORY_CREATED',
    changed_fields: '[]',
  });
  await assert.rejects(
    source.transaction(async (tx) => {
      await tx.query(
        "UPDATE password_categories SET deleted_at=CURRENT_TIMESTAMP WHERE name='Gmail'",
      );
      await v6.up(tx.queryRunner);
    }),
    /PASSWORD_CATEGORY_MIGRATION_CONFLICT/,
  );
  const original = process.env.PASSWORD_ENCRYPTION_KEY_V1;
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = '';
  await assert.rejects(
    source.transaction((tx) => v6.up(tx.queryRunner)),
    /PASSWORD_CATEGORY_MIGRATION_CONFLICT/,
  );
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = original;
  await assert.rejects(
    source.transaction(async (tx) => {
      await v6.up(tx.queryRunner);
      throw Error('rollback probe');
    }),
    /rollback probe/,
  );
  assert.equal((await m.query('SELECT * FROM password_categories'))[0].project_id, undefined);
  source.migrations.push(v6);
  await source.runMigrations();
  const clientRole = randomUUID(),
    legacyClient = randomUUID();
  await insert('roles', { id: clientRole, name: 'Client', seed_key: 'client' });
  await insert('users', {
    id: legacyClient,
    name: 'Client',
    first_name: 'Client',
    role_id: clientRole,
    password: 'unusable',
    email: 'fixture@example.org',
  });
  await assert.rejects(
    source.transaction((tx) => v7.up(tx.queryRunner)),
    /CLIENT_COMPANY_MAP/,
  );
  await insert('user_projects', { user_id: legacyClient, project_id: projects[0].id });
  await insert('password_recipients', {
    password_id: rows[0].id,
    user_id: legacyClient,
    recipient_type: 'ACCESS_GIVEN_TO',
  });
  await insert('password_recipients', {
    password_id: rows[2].id,
    user_id: legacyClient,
    recipient_type: 'FORWARDED_TO',
  });
  await assert.rejects(
    source.transaction(async (tx) => {
      await v7.up(tx.queryRunner);
      throw Error('V7 rollback probe');
    }),
    /V7 rollback probe/,
  );
  assert.equal((await m.query('SELECT * FROM projects'))[0].company_id, undefined);
  source.migrations.push(v7);
  await source.runMigrations();
  // At the V8 boundary preserve assigned and imported actions and pre-category proposals.
  const pendingAction = randomUUID();
  for (const [id, status, origin] of [
    [pendingAction, 'IN_PROGRESS', 'MANUAL'],
    [randomUUID(), 'COMPLETED', 'EXCEL'],
  ]) {
    await insert('action_tracker_items', {
      id,
      project_id: projects[0].id,
      reference_no: 'ACT-' + status,
      action: 'Existing',
      created_by: legacyClient,
      owner_id: legacyClient,
      priority: 'HIGH',
      date_raised: '2025-01-01',
      due_date: '2025-01-02',
      identity_hash: id,
      status,
      source: origin,
    });
  }
  await insert('action_retask_requests', {
    action_id: pendingAction,
    requested_by: legacyClient,
    request_reason: 'Legacy',
    original_data: '{}',
    proposed_changes: '{"action":"Updated"}',
    action_version: 1,
    status: 'PENDING',
  });
  const originals = await m.query('SELECT * FROM action_tracker_items ORDER BY reference_no');
  const pending = await m.query('SELECT * FROM action_retask_requests');
  source.migrations.push(v9);
  await source.runMigrations();
  assert.deepEqual(
    await m.query('SELECT * FROM action_tracker_items ORDER BY reference_no'),
    originals.map((row) => ({ ...row, task_category_id: null })),
  );
  assert.deepEqual(await m.query('SELECT * FROM action_retask_requests'), pending);
  await source.undoLastMigration();
  assert.deepEqual(
    await m.query('SELECT * FROM action_tracker_items ORDER BY reference_no'),
    originals,
  );
  await source.runMigrations();
  assert.deepEqual(await source.runMigrations(), []);
  assert.equal(await m.count('PasswordCategory'), 3);
  assert.equal((await m.query('SELECT * FROM password_category_archive')).length, 3);
  assert.equal((await m.query('SELECT * FROM password_category_map')).length, 3);
  assert.equal(await m.count('PasswordRecipient'), 5);
  const mapped = await m.findOneByOrFail('User', { id: legacyClient });
  assert.ok(mapped.companyId && mapped.restrictProjects);
  assert.equal(
    (await m.findOneByOrFail('Project', { id: projects[0].id })).companyId,
    mapped.companyId,
  );
  assert.deepEqual(
    (await m.find('PasswordGrant')).map((x) => x.passwordId),
    [rows[0].id],
  );
  assert.equal(await m.count('PasswordAudit'), 4);
  assert.equal(
    (await m.findOneByOrFail('PasswordAudit', { legacyCategoryId: unused })).categoryId,
    null,
  );
  const service = require('../src/services/password-category.service');
  const credentials = require('../src/services/project-password.service');
  const a = { account: { id: randomUUID() }, permissions: [], projects, isSuperAdmin: true };
  const cats = [];
  for (const [i, r] of rows.entries()) {
    const p = await m
      .createQueryBuilder('ProjectPassword', 'p')
      .withDeleted()
      .addSelect(['p.encryptedPassword', 'p.passwordIv', 'p.passwordAuthTag', 'p.keyVersion'])
      .where({ id: r.id })
      .getOneOrFail();
    assert.equal(p.projectId, r.projectId);
    assert.equal(p.username, 'demo' + i);
    assert.equal(
      (await m.findOneByOrFail('PasswordAudit', { passwordId: r.id })).categoryId,
      p.categoryId,
    );
    for (const key of Object.keys(r.sealed)) assert.ok(p[key] === r.sealed[key]);
    assert.ok(decryptCredential(p) === r.secret);
    const c = await service.details(a, r.projectId, p.categoryId);
    assert.ok(c.requiresLinkSetup && c.isInUse && c.link === null);
    assert.throws(() => service.requireLink(c), { code: 'PASSWORD_CATEGORY_LINK_NOT_CONFIGURED' });
    assert.deepEqual(await service.dropdown(r.projectId), []);
    if (!p.deletedAt)
      assert.equal(
        (await credentials.details(a, r.projectId, r.id)).category.requiresLinkSetup,
        true,
      );
    cats.push(c);
  }
  for (const key of ['role', 'permission', 'admin'])
    await Object.values(require('../src/database/seeders/' + key + '.seeder'))[0](m);
  const actor = await m
    .createQueryBuilder('User', 'u')
    .addSelect('u.tokenVersion')
    .innerJoinAndSelect('u.role', 'r')
    .where({ email: 'admin@example.com' })
    .getOneOrFail();
  const access = await require('../src/services/access.service').resolveAccess(actor);
  const policy = { all: ['settings.password_categories.edit'] },
    projectId = projects[0].id;
  const create = () =>
    credentials.write(access, { all: ['project.passwords.create'] }, projectId, undefined, {
      kind: 'create',
      body: { categoryId: cats[0].id, username: 'new', password: randomUUID() },
    });
  await credentials.write(access, { all: ['project.passwords.edit'] }, projectId, rows[0].id, {
    kind: 'edit',
    body: { comments: 'Unrelated change', categoryId: cats[0].id },
  });
  await assert.rejects(create(), { code: 'PASSWORD_CATEGORY_LINK_NOT_CONFIGURED' });
  const link = 'https://example.org/login';
  await service.write(access, policy, projectId, cats[0].id, { link });
  assert.equal((await credentials.details(access, projectId, rows[0].id)).category.link, link);
  assert.equal((await service.dropdown(projectId))[0].link, link);
  await create();
  assert.notEqual(cats[0].id, cats[1].id);
  await assert.rejects(m.update('ProjectPassword', rows[0].id, { categoryId: cats[1].id }));
  await assert.rejects(m.insert('PasswordCategory', { projectId: projects[0].id, name: 'gmail' }));
  if (sqlDir) {
    const diff = await source.driver.createSchemaBuilder().log();
    assert.deepEqual(
      diff.upQueries
        .filter((q) => /password_categories|project_passwords|password_audit_logs/.test(q.query))
        .map((q) => q.query),
      [],
    );
  }
});
