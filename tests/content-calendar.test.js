const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const {
  create,
  list,
  bulk,
  edit,
  change,
} = require('../src/validators/content-calendar.validator');
const { headlineHash, review, schedule } = require('../src/utils/content-calendar-date');
const { excelDate, excelTime } = require('../src/utils/content-calendar-excel');
const input = {
  publishDate: '2026-12-15',
  publishTime: '12:30',
  headline: ' New Product ',
  format: 'STATIC',
  focus: ' Full range ',
};
test('manual defaults preserve display text', () => {
  const row = create.parse(input);
  assert.equal(row.headline, input.headline);
  assert.equal(row.focus, 'Full range');
  assert.equal(row.platform, 'INSTAGRAM');
  assert.equal(row.timezone, 'Europe/London');
  assert.equal(row.status, 'PLANNED');
  assert.equal(row.scheduledAt.toISOString(), '2026-12-15T12:30:00.000Z');
  assert.equal(headlineHash(row.headline), headlineHash('new   PRODUCT'));
});
for (const [field, values] of Object.entries({
  publishDate: [undefined, '2026-02-29', '15/12/2026', '0000-01-01'],
  publishTime: ['7:00', '13:00:00', '24:01', '11:60', undefined],
  timezone: ['Mars/Rome', '+01:00', '2025'],
  platform: ['FACEBOOK'],
  status: ['DRAFT'],
  focus: [' ', undefined, 'a'.repeat(256)],
  headline: ['', undefined, 'a'.repeat(1001)],
  format: ['Static', 'VIDEO', undefined],
  driveLocation: [
    'https://name:password@example.org',
    'https://@example.org',
    'https://example.org/ bad',
    'http:///path',
    'https://example.org/' + 'a'.repeat(2048),
  ],
  link: ['data:text/plain,test', 'ftp://example.org', 'javascript:void(0)', 'https://'],
  caption: ['a'.repeat(10001)],
  hashtags: ['a'.repeat(5001)],
  businessGoal: ['a'.repeat(2001)],
  measureAfter7Days: ['a'.repeat(1001)],
  projectId: [crypto.randomUUID()],
  createdBy: [crypto.randomUUID()],
  source: ['EXCEL'],
  deletedAt: [null],
}))
  for (const [index, value] of values.entries())
    test('reject invalid ' + field + ' #' + index, () =>
      assert.equal(create.safeParse({ ...input, [field]: value }).success, false),
    );
test('Publication timestamp requires published status and cannot be in the future', () => {
  assert.equal(
    change.safeParse({ status: 'READY', publishedAt: '2020-01-01T00:00:00Z' }).success,
    false,
  );
  assert.equal(
    change.safeParse({ status: 'PUBLISHED', publishedAt: '2099-01-01T00:00:00Z' }).success,
    false,
  );
});
test('Only dedicated routes can change status and schedule', () => {
  for (const key of ['status', 'publishedAt', 'publishDate', 'timezone', 'updatedBy', 'projectId'])
    assert.equal(edit.safeParse({ [key]: 'x' }).success, false);
});
test('bounded filters, sort and bulk identity', () => {
  for (const q of [
    { limit: 101 },
    { sortBy: 'id desc' },
    { fromDate: '2026-02-01', toDate: '2025-12-31' },
  ])
    assert.equal(list.safeParse(q).success, false);
  const id = crypto.randomUUID();
  assert.deepEqual(bulk.parse({ ids: [id, id], status: 'READY' }).ids, [id]);
  assert.equal(bulk.safeParse({ ids: Array(101).fill(id), status: 'READY' }).success, false);
});
test('UK DST gap rejected, overlap uses first occurrence', () => {
  assert.throws(() => schedule('2026-03-29', '01:30', 'Europe/London'));
  assert.equal(
    schedule('2026-10-25', '01:30', 'Europe/London').toISOString(),
    '2026-10-25T00:30:00.000Z',
  );
  assert.equal(
    schedule('2026-07-01', '00:15', 'Europe/London').toISOString(),
    '2026-06-30T23:15:00.000Z',
  );
});
test('Review begins at local midnight across DST', () => {
  const published = new Date('2026-03-25T23:30:00Z');
  assert.deepEqual(review(published, 'Europe/London', new Date('2026-03-31T23:00:00Z')), {
    reviewDate: '2026-04-01',
    isReviewDue: true,
  });
  assert.equal(
    review(published, 'Europe/London', new Date('2026-03-31T22:59:59Z')).isReviewDue,
    false,
  );
});
for (const [value, expected, epoch = false] of [
  ['Tue 15 Dec 26', '2026-12-15'],
  ['Fri 18 Dec 26', '2026-12-18'],
  ['Mon 21 Dec 26', '2026-12-21'],
  ['15 Dec 2026', '2026-12-15'],
  ['Mon 15 Dec 26', ''],
  ['31/12/2026', '2026-12-31'],
  ['31-12-2026', '2026-12-31'],
  ['12/15/2026', ''],
  ['Thur 17th Dec 26', '2026-12-17'],
  ['Thursday 17th December 2026', '2026-12-17'],
  ['Thurs 17th Dec 26', '2026-12-17'],
  ['Wed 17th Dec 26', ''],
  ['05 Jan 2027', '2027-01-05'],
  ['2026/12/15', '2026-12-15'],
  ['15 December 2026', '2026-12-15'],
  ['Dec 15, 2026', '2026-12-15'],
  ['15th Dec 2026', '2026-12-15'],
  [undefined, ''],
  [61, '1900-03-01'],
  [60, ''],
  [0, '1904-01-01', true],
  [new Date('2027-01-01T00:00:00Z'), '2027-01-01'],
])
  test('Excel date ' + value, () => assert.equal(excelDate(value, epoch), expected));
for (const [value, expected] of [
  [0.5, '12:00'],
  ['12:30', '12:30'],
  ['7:45 AM', '07:45'],
  ['6:30 PM', '18:30'],
  ['12:00 AM', '00:00'],
  ['12:30:00', '12:30'],
  ['12:30:00 PM', '12:30'],
  ['12.30', '12:30'],
  ['12:30 UK', '12:30'],
  ['24:00', ''],
  ['12:70', ''],
  [1, ''],
])
  test('Excel time ' + value, () => assert.equal(excelTime(value), expected));
