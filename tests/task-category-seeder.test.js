const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

require('ts-node/register/transpile-only');

const EXPECTED_DEFAULTS = [
  'Website Content Writing',
  'Graphic Designing',
  'Website Development',
  'Social Media Marketing',
  'Video Editing',
  'SEO',
  'Meta Advertising',
  'Website Maintenance',
];

test('Default Task Category seeder and project creation initialization', async (t) => {
  const cwd = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-seeder-'));
  const db = new PGlite();

  t.after(async () => {
    process.chdir(cwd);
    await db.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  });

  process.chdir(temp);
  fs.mkdirSync('env');
  fs.writeFileSync('.env', 'APP_ENV=stage');
  fs.writeFileSync(
    'env/.env.stage',
    `INITIAL_COMPANY_NAME=Seeder Co
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=pms_seeder_test
DB_USERNAME=test
DB_PASSWORD=test
DB_SSL=false
JWT_SECRET=${randomUUID()}
JWT_EXPIRES_IN=1h
PORT=5000
APP_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000
ADMIN_EMAIL=admin@example.com
ADMIN_NAME=Admin
ADMIN_PASSWORD=${randomUUID()}
SMTP_HOST=invalid
SMTP_PORT=465
SMTP_USER=test
SMTP_PASSWORD=test
EMAIL_FROM=test@example.com`,
  );

  const { source } = require('../src/database/data-source');
  const conn = new EventEmitter();
  conn.query = async (sql, params) => {
    const raw = params?.length ? await db.query(sql, params) : (await db.exec(sql)).at(-1);
    return {
      ...raw,
      command: sql.trim().split(/\s/)[0],
      rowCount: raw?.affectedRows ?? raw?.rows.length,
    };
  };
  source.driver.createPool = async () => ({
    connect: (cb) => cb(null, conn, () => {}),
    end: (cb) => cb(),
  });
  await source.initialize();
  t.after(() => source.destroy());
  await source.runMigrations();

  const { seedRoles } = require('../src/database/seeders/role.seeder');
  const { seedPermissions } = require('../src/database/seeders/permission.seeder');
  const { seedAdmin } = require('../src/database/seeders/admin.seeder');
  const { seedProjects } = require('../src/database/seeders/project.seeder');
  const {
    DEFAULT_TASK_CATEGORIES,
    seedTaskCategories,
    seedDefaultTaskCategoriesForProject,
  } = require('../src/database/seeders/task-category.seeder');
  const { create: createProject } = require('../src/services/project.service');
  const { save: saveCategory } = require('../src/services/task-category.service');

  assert.deepEqual([...DEFAULT_TASK_CATEGORIES], EXPECTED_DEFAULTS);

  const m = source.manager;
  let adminUser;
  let companyId;
  let projectAId;
  let projectBId;
  let deletedProjectId;

  await source.transaction(async (tx) => {
    await seedRoles(tx);
    await seedPermissions(tx);
    await seedAdmin(tx);
    adminUser = await tx
      .createQueryBuilder('User', 'u')
      .addSelect('u.tokenVersion')
      .innerJoinAndSelect('u.role', 'role')
      .where('u.email = :email', { email: 'admin@example.com' })
      .getOneOrFail();
    await seedProjects(tx, adminUser.id);
    const projects = await tx.find('Project');
    assert.equal(projects.length, 2);
    projectAId = projects[0].id;
    projectBId = projects[1].id;
    companyId = projects[0].companyId;

    // Pre-create a normalized-equivalent category and a custom category in Project B
    await tx.insert('TaskCategory', {
      projectId: projectBId,
      name: '  graphic   designing ',
      normalizedName: 'graphic designing',
      isActive: false,
      createdBy: adminUser.id,
    });
    await tx.insert('TaskCategory', {
      projectId: projectBId,
      name: 'Custom Strategy',
      normalizedName: 'custom strategy',
      isActive: true,
      createdBy: adminUser.id,
    });

    // Create a soft-deleted project that must be skipped
    const delProj = await tx.save('Project', {
      companyId,
      key: 'deleted_proj',
      name: 'Deleted Project',
      createdBy: adminUser.id,
      isActive: true,
      deletedAt: new Date(),
    });
    deletedProjectId = delProj.id;
  });

  // First seeder run
  const firstStats = await source.transaction((tx) => seedTaskCategories(tx, adminUser.id));
  assert.equal(firstStats.projectsInspected, 2);
  assert.equal(firstStats.projectsInitialized, 2);
  assert.equal(firstStats.categoriesCreated, 15); // 8 in A + 7 in B
  assert.equal(firstStats.existingMatched, 1); // graphic designing in B
  assert.equal(firstStats.projectsSkipped, 0);

  const catsA = await m.find('TaskCategory', { where: { projectId: projectAId } });
  const catsB = await m.find('TaskCategory', { where: { projectId: projectBId } });
  const catsDeleted = await m.find('TaskCategory', { where: { projectId: deletedProjectId } });

  assert.equal(catsA.length, 8);
  assert.deepEqual(
    catsA.map((c) => c.name).sort(),
    [...EXPECTED_DEFAULTS].sort(),
  );
  assert.ok(catsA.every((c) => c.isActive === true && c.createdBy === adminUser.id));

  // Independent UUIDs across projects
  const idsA = new Set(catsA.map((c) => c.id));
  for (const c of catsB) {
    assert.ok(!idsA.has(c.id));
  }

  // Existing matched & custom categories in Project B are preserved untouched
  assert.equal(catsB.length, 9);
  const matchedGraphic = catsB.find((c) => c.normalizedName === 'graphic designing');
  assert.equal(matchedGraphic.name, '  graphic   designing ');
  assert.equal(matchedGraphic.isActive, false);
  assert.ok(catsB.some((c) => c.name === 'Custom Strategy'));
  assert.equal(catsDeleted.length, 0);

  // Admin renames, deactivates, and deletes defaults in Project A
  const access = {
    isSuperAdmin: true,
    account: adminUser,
    permissions: ['project.task_category.view', 'project.task_category.edit', 'project.task_category.delete', 'project.task_category.change_status'],
    projects: [{ id: projectAId, companyId }],
  };
  const graphicA = catsA.find((c) => c.name === 'Graphic Designing');
  const seoA = catsA.find((c) => c.name === 'SEO');
  const videoA = catsA.find((c) => c.name === 'Video Editing');

  await source.transaction(async (tx) => {
    await saveCategory(tx, access, projectAId, graphicA.id, { name: 'Creative Designing' });
    await saveCategory(tx, access, projectAId, seoA.id, { isActive: false });
    await saveCategory(tx, access, projectAId, videoA.id, null);
  });

  // Second seeder run: idempotent, skips initialized projects, does not undo admin edits
  const secondStats = await source.transaction((tx) => seedTaskCategories(tx, adminUser.id));
  assert.equal(secondStats.projectsInitialized, 0);
  assert.equal(secondStats.categoriesCreated, 0);
  assert.equal(secondStats.projectsSkipped, 2);

  const catsAAfter = await m.find('TaskCategory', { where: { projectId: projectAId } });
  assert.equal(catsAAfter.length, 7);
  assert.ok(catsAAfter.some((c) => c.id === graphicA.id && c.name === 'Creative Designing'));
  assert.ok(!catsAAfter.some((c) => c.name === 'Graphic Designing'));
  assert.ok(catsAAfter.some((c) => c.id === seoA.id && c.isActive === false));
  assert.ok(!catsAAfter.some((c) => c.id === videoA.id));

  // New project created via project.service.ts automatically gets 8 default categories
  const createdProj = await createProject(adminUser, 'Brand New Project', companyId);
  const newProjCats = await m.find('TaskCategory', { where: { projectId: createdProj.id } });
  assert.equal(newProjCats.length, 8);
  assert.deepEqual(
    newProjCats.map((c) => c.name).sort(),
    [...EXPECTED_DEFAULTS].sort(),
  );

  // Concurrent initialization on an unseeded project does not create duplicates
  let unseededId;
  await source.transaction(async (tx) => {
    const u = await tx.save('Project', {
      companyId,
      key: 'concurrent_proj',
      name: 'Concurrent Project',
      createdBy: adminUser.id,
      isActive: true,
    });
    unseededId = u.id;
  });
  const firstInit = await source.transaction((tx) =>
    seedDefaultTaskCategoriesForProject(tx, unseededId, adminUser.id),
  );
  const secondInit = await source.transaction((tx) =>
    seedDefaultTaskCategoriesForProject(tx, unseededId, adminUser.id),
  );
  assert.equal(firstInit.initialized, true);
  assert.equal(firstInit.created, 8);
  assert.equal(secondInit.skipped, true);
  assert.equal(secondInit.created, 0);
  const concurrentCats = await m.find('TaskCategory', { where: { projectId: unseededId } });
  assert.equal(concurrentCats.length, 8);
});
