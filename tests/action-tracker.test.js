const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const { today, calculateActionFlag } = require('../src/utils/action-tracker-flag');
const {
  createSchema,
  excelSchema,
  assign,
  edit,
  list,
  bulkAssign,
  settings,
} = require('../src/validators/action-tracker.validator');
const { identity } = require('../src/services/action-tracker.service');
const day = '2026-12-17';
for (const [date, dueDate, flag, days] of [
  [day, '2026-12-05', 'OVERDUE', -12],
  [day, day, 'DUE_TODAY', 0],
  [day, '2026-12-18', 'DUE_SOON', 1],
  [day, '2026-12-20', 'DUE_SOON', 3],
  [day, '2026-12-21', 'ON_TRACK', 4],
  ['2026-12-31', '2027-01-02', 'DUE_SOON', 2],
  ['2024-03-01', '2024-02-28', 'OVERDUE', -2],
]) {
  test('Tracker calendar ' + date + ' to ' + dueDate, () => {
    for (const status of [
      'NOT_STARTED',
      'IN_PROGRESS',
      'WAITING_ON_THEM',
      'WAITING_ON_US',
      'ON_HOLD',
    ]) {
      assert.deepEqual(calculateActionFlag({ dueDate, status }, date), {
        flag,
        daysRemaining: days,
        overdueDays: Math.max(0, -days),
        isOverdue: days < 0,
      });
    }
    for (const status of ['CANCELLED', 'COMPLETED']) {
      const result = calculateActionFlag({ dueDate, status }, date);
      assert.equal(result.flag, status === 'CANCELLED' ? null : status);
      assert.equal(result.overdueDays, 0);
      assert.equal(result.isOverdue, false);
    }
  });
}
test('London daylight saving changes the business date at UTC 23:00 in June', () => {
  assert.equal(today(new Date('2026-06-01T23:00Z'), 'Europe/London'), '2026-06-02');
  assert.equal(today(new Date('2026-12-01T23:00Z'), 'Europe/London'), '2026-12-01');
});
const ownerId = crypto.randomUUID(),
  input = {
    assignedTo: ownerId,
    estimatedHours: 1.25,
    action: 'Send rates',
    dueDate: day,
    priority: 'HIGH',
  };
test('Manual and spreadsheet validation, defaults and immutable fields', () => {
  const manual = createSchema,
    excel = excelSchema(day);
  const action = excel.parse(input);
  assert.equal(action.dateRaised, day);
  assert.equal(action.status, 'NOT_STARTED');
  assert.ok(manual.safeParse({ action: 'Title' }).success);
  for (const estimatedHours of [undefined, 0, -1, 1.234, '2', NaN, 1e8])
    assert.ok(
      !assign.safeParse({ assignedTo: ownerId, priority: 'HIGH', dueDate: day, estimatedHours })
        .success,
    );
  for (const estimatedHours of [0.5, 1, 1.25, 2.5, 8, 12.75, 40])
    assert.ok(
      assign.safeParse({ assignedTo: ownerId, priority: 'HIGH', dueDate: day, estimatedHours })
        .success,
    );
  for (const delta of [
    { action: ' ' },
    { driveLink: 'file:///test' },
    { dateRaised: day },
    { person: 'Contact' },
    { status: 'IN_PROGRESS' },
    { projectId: ownerId },
    { createdBy: ownerId },
    { referenceNo: 'A' },
  ])
    assert.ok(!manual.safeParse({ ...input, ...delta }).success);
  for (const [key, size] of Object.entries({
    action: 5000,
    person: 255,
    referenceNo: 50,
    businessUnit: 255,
    whyItMatters: 3000,
    notes: 5000,
  })) {
    assert.ok(!manual.safeParse({ ...input, [key]: 'x'.repeat(size + 1) }).success);
  }
  for (const key of [
    'flag',
    'id',
    'referenceNo',
    'createdBy',
    'source',
    'ownerId',
    'projectId',
    'updatedAt',
    'deletedAt',
    'notes',
    'dueDate',
    'status',
  ])
    assert.ok(!edit.safeParse({ [key]: ownerId }).success);
  for (const trackerName of [' ', 'X', 'a'.repeat(256)])
    assert.ok(!settings.safeParse({ trackerName, trackerOwnerId: ownerId }).success);
  assert.equal(identity(action), identity({ ...action, action: ' send  RATES ' }));
  assert.notEqual(identity(action), identity({ ...action, assignedTo: crypto.randomUUID() }));
  assert.ok(!bulkAssign.safeParse({ ownerId, ids: Array(101).fill(ownerId) }).success);
  for (const q of [
    { limit: 101 },
    { flag: 'LATE' },
    { sortBy: 'id; DROP TABLE' },
    { dueFrom: day, dueTo: '2020-01-01' },
  ])
    assert.ok(!list.safeParse(q).success);
});
