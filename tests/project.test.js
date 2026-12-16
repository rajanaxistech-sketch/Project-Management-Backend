const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const { name, status } = require('../src/validators/project.validator');
const {
  dependencies,
  requireUnused,
  actions,
  assertUnused,
} = require('../src/services/project-usage.service');
test('Unicode display names, limits and protected fields', () => {
  assert.equal(name.parse({ name: '  Café   भारत 2 & Co.  ' }).name, 'Café भारत 2 & Co.');
  assert.equal(name.parse({ name: 'Z'.repeat(150) }).name.length, 150);
  for (const field of [
    'id',
    'key',
    'createdBy',
    'updatedBy',
    'createdAt',
    'updatedAt',
    'deletedAt',
    'deletedBy',
    'isActive',
    'canDelete',
    'isInUse',
  ])
    assert.throws(() => name.parse({ name: 'Valid', [field]: true }));
  for (const isActive of [1, 0, 'true', null, []]) assert.throws(() => status.parse({ isActive }));
});
const id = crypto.randomUUID();
for (const key of [
  'contentCalendar',
  'passwords',
  'tasks',
  'actionTracker',
  'documents',
  'images',
  'files',
  'assignedUsers',
  'assignedRoles',
]) {
  test('Mock dependency blocks removal and allows editing: ' + key, async () => {
    const registry = { [key]: async () => [{ projectId: id, count: '2' }] };
    const counts = (await dependencies({}, [id], true, registry)).get(id);
    assert.equal(counts[key], 2);
    const flags = actions(Object.values(counts).some(Boolean), true);
    assert.ok(flags.canEdit && !flags.canDeactivate && !flags.canDelete);
    for (const operation of ['deleted', 'deactivated'])
      assert.throws(
        () => assertUnused({ ...flags, dependencies: counts, totalDependencies: 2 }, operation),
        { status: 409, code: 'PROJECT_IN_USE' },
      );
  });
}
test('Mock grouped dependencies stay isolated and failures block deletion', async () => {
  const other = crypto.randomUUID();
  const rows = await dependencies({}, [id, other], true, {
    tasks: async () => [{ projectId: id, count: 1 }],
    files: async () => [{ projectId: id, count: 3 }],
  });
  assert.deepEqual(rows.get(id), { tasks: 1, files: 3 });
  assert.deepEqual(rows.get(other), { tasks: 0, files: 0 });
  assert.throws(
    () =>
      assertUnused(
        { ...actions(true, true), dependencies: rows.get(id), totalDependencies: 4 },
        'deleted',
      ),
    { status: 409 },
  );
  await assert.rejects(
    requireUnused(
      {
        createQueryBuilder() {
          throw Error('DB unavailable');
        },
      },
      id,
      true,
      'deleted',
    ),
    { code: 'PROJECT_USAGE_CHECK_FAILED', status: 500 },
  );
});
