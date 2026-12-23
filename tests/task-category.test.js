const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
require('ts-node/register/transpile-only');
const v = require('../src/validators/task-category.validator');
const tracker = require('../src/validators/action-tracker.validator');
const collection = require('../postman/collection.json');
const pm = collection.item.find((x) => x.name === 'Project Management').item;
const cats = pm.find((x) => x.name === 'Task Category').item;
const actions = pm
  .find((x) => x.name === 'Action Tracker V5')
  .item.find((x) => x.name === 'Task Category V9').item;
test('Category names preserve display case, unify composed Unicode and reject protected properties', () => {
  assert.equal(v.name.parse('  Équipe     R&D '), 'Équipe R&D');
  assert.equal(v.categoryKey('E\u0301QUIPE   R&D'), v.categoryKey('équipe R&D'));
  for (const key of [
    'id',
    'isActive',
    'projectId',
    'createdAt',
    'createdBy',
    'updatedBy',
    'deletedAt',
    'normalizedName',
  ])
    assert.throws(() => v.category.parse({ name: 'Valid', [key]: true }));
  for (const name of ['\u0001', 'a\nb', '\u007f', '\ud800', '  ', 'a'.repeat(101)])
    assert.throws(() => v.name.parse(name));
});
test('V9 menu precedes tracker, includes all five permissions and keeps tasks retired', () => {
  const { catalog, registered } = require('../src/constants/permissions');
  const children = catalog.find((x) => x.key === 'project').children;
  const item = children[children.findIndex((x) => x.key === 'project.action_tracker') - 1];
  assert.equal(item.key, 'project.task_category');
  assert.deepEqual(item.actions, ['view', 'create', 'edit', 'delete', 'change_status']);
  assert.ok(!registered.has('project.tasks.view'));
});
test('Re-task preserves category omission, replacement and null removal', () => {
  const id = crypto.randomUUID();
  for (const proposedChanges of [
    { action: 'Edit' },
    { taskCategoryId: id },
    { taskCategoryId: null },
  ])
    assert.deepEqual(
      tracker.request.parse({ requestReason: 'Test', proposedChanges }).proposedChanges,
      proposedChanges,
    );
  assert.throws(() => tracker.list.parse({ taskCategoryId: id, uncategorized: 'true' }));
  assert.throws(() => tracker.approve.parse({ taskCategoryId: id }));
});
test('V9 Postman requests match router methods and cURL commands', () => {
  const vars = new Set(collection.variable.map((x) => x.key));
  const registered = (module) =>
    [
      ...fs
        .readFileSync('src/routes/' + module + '.routes.ts', 'utf8')
        .matchAll(/router\.(post|patch|get|delete|put)\(\s*'([^']+)'/g),
    ].map((m) => m[1].toUpperCase() + ' ' + m[2]);
  const covered = new Set();
  for (const [group, module] of [
    [cats, 'task-category'],
    [actions, 'action-tracker'],
  ]) {
    const docs = fs.readFileSync('docs/' + module + '-curl.md', 'utf8');
    const routes = registered(module);
    for (const entry of group) {
      const r = entry.request;
      assert.equal(r.auth.type, 'bearer');
      assert.ok(entry.event.some((x) => x.listen === 'test'));
      for (const [, key] of JSON.stringify(r).matchAll(/{{(\w+)}}/g)) assert.ok(vars.has(key), key);
      const command = r.description.split('~~~bash\n')[1].split('\n~~~')[0];
      assert.ok(docs.includes(command) && !command.includes('undefined'), entry.name);
      if (r.body?.raw) JSON.parse(r.body.raw);
      if (r.body?.mode === 'formdata')
        assert.ok(r.body.formdata.some((f) => f.key === 'file' && f.type === 'file'));
      for (const response of entry.response) if (response.body) JSON.parse(response.body);
      const path =
        r.url
          .split('?')[0]
          .replace(
            '{{baseUrl}}/projects/{{projectId}}/' +
              (group === cats ? 'task-categories' : 'action-tracker'),
            '',
          )
          .replace('{{actionId}}', ':id')
          .replace('{{retaskRequestId}}', ':requestId')
          .replace('{{taskCategoryId}}', ':categoryId') || '/';
      const key = r.method + ' ' + path;
      if (group === cats) covered.add(key);
      if (path.includes('dashboard'))
        assert.ok(fs.readFileSync('src/routes/index.ts', 'utf8').includes('/dashboard/:widget'));
      else if (path.endsWith('work-summary'))
        assert.ok(fs.readFileSync('src/routes/work.routes.ts', 'utf8').includes(path));
      else assert.ok(routes.includes(key), key);
    }
  }
  assert.equal(cats.length, 14);
  assert.deepEqual(covered, new Set(registered('task-category')));
});
