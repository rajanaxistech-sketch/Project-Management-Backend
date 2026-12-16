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
  assert.equal(registered.size, 14);
});
