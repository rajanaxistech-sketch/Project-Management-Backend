const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const v = require('../src/validators/user.validator');
const roles = require('../src/validators/role.validator');
const { registered } = require('../src/constants/permissions');
test('SQL Server GUIDs are normalized and validated before use', () => {
  const id = '860F74D8-25F9-F111-8F47-74782724E4D0';
  assert.equal(v.role.parse({ roleId: id }).roleId, id.toLowerCase());
  assert.equal(v.projects.safeParse({ projectIds: [id, id.toLowerCase()] }).success, false);
  assert.equal(v.role.safeParse({ roleId: 'invalid' }).success, false);
  assert.deepEqual(v.projects.parse({ projectIds: [] }).projectIds, []);
});
test('strict profile and assignment boundaries', () => {
  for (const prop of ['email', 'password', 'isActive', 'roleId', 'projectIds', 'isSystemRole']) {
    assert.equal(v.profile.safeParse({ firstName: 'Test', [prop]: 'x' }).success, false);
  }
  assert.equal(v.profile.safeParse({ mobileNumber: '123' }).success, false);
  assert.equal(v.profile.safeParse({ mobileNumber: '+919876543210' }).success, true);
  assert.equal(roles.create.safeParse({ name: 'Admin', isSystemRole: true }).success, false);
  assert.equal(roles.create.parse({ name: ' Reviewer ' }).name, 'Reviewer');
  assert.equal(roles.permissions.safeParse({ permissionKeys: ['a', 'a'] }).success, false);
});
test('menu order, scope, action filtering and permission matrix', () => {
  const { catalog } = require('../src/constants/permissions');
  const { menus } = require('../src/services/access.service');
  const rows = catalog.flatMap((parent) =>
    parent.children.flatMap((child) =>
      child.actions.map((action) => ({
        key: child.key + '.' + action,
        label: action,
        module: { ...child, parent },
      })),
    ),
  );
  const access = { catalog: rows, permissions: [...registered] };
  assert.equal(registered.size, 57);
  const groups = menus(access);
  assert.deepEqual(
    groups.map((g) => g.label),
    ['Project Management', 'Settings Master'],
  );
  assert.deepEqual(
    groups[1].children.map((c) => c.label),
    ['Company Master', 'Role Management', 'User Management', 'Project Master'],
  );
  assert.deepEqual(
    groups[0].children.map((c) => c.label),
    [
      'Dashboard',
      'Approvals',
      'Password Category Management',
      'Password Management',
      'Content Calendar',
      'Task Category',
      'Action Tracker',
      'Document Library',
    ],
  );
  const children = groups.flatMap((g) => g.children);
  assert.equal(new Set(children.map((c) => c.routePath)).size, 12);
  for (const [i, c] of children.entries()) {
    assert.equal(c.dataScope, i < 8 ? 'PROJECT' : 'GLOBAL');
    assert.ok(c.icon);
    assert.ok(c.actions.some((a) => a.key === c.key + '.view'));
  }
  access.permissions = ['settings.users.edit', 'project.action_tracker.view'];
  const limited = menus(access);
  assert.equal(limited.length, 1);
  assert.deepEqual(
    limited[0].children.map((c) => c.routePath),
    ['/project/action-tracker'],
  );
  assert.deepEqual(
    limited[0].children[0].actions.map((a) => a.key),
    ['project.action_tracker.view'],
  );
  access.permissions = ['settings.users.edit'];
  assert.deepEqual(menus(access), []);
  assert.equal(menus(access, true).flatMap((g) => g.children).length, 12);
});
