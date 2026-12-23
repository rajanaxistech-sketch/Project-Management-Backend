const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
const JSZip = require('jszip');
require('ts-node/register/transpile-only');
const { parse, workbook } = require('../src/utils/action-tracker-excel');
const { directory } = require('../src/services/action-tracker-excel.service');
const titles = [
  'Owner',
  ' Ref ',
  'Action',
  'Person',
  'Priority',
  'Due Date',
  'Date Raised',
  'Notes/Update',
  'Status',
  'Project/BU',
  'Why It Matters',
  'Flag',
];
const row = [
  'Kamaljit',
  '',
  'Send rates',
  'Partner',
  'critical',
  '05 Dec 2026',
  '20 Nov 2026',
  'Example\nProgress',
  'Waiting on them',
  'Project',
  'Budget',
  { formula: '1+1' },
];
async function sample(edit) {
  const book = new Workbook(),
    s = book.addWorksheet('First');
  s.addRow(titles);
  s.addRow(row);
  edit?.(s, book);
  return book.xlsx.writeBuffer();
}
test('Tracker reads only first matching visible sheet, reordered columns and exact markers', async () => {
  const result = await parse(
    await sample((s, b) => {
      s.getCell('H1').value = 'Notes /\nUpdate';
      s.addRow([]);
      s.addRow(row.map((x, i) => (i === 1 ? ' example ' : i === 7 ? 'DELETE THIS ROW' : x)));
      s.addRow(row.map((x, i) => (i === 1 ? 'EXAMPLE' : x)));
      const other = b.addWorksheet('Second');
      other.addRow(titles);
      other.addRow(row);
    }),
  );
  assert.equal(result.skippedExampleRows, 2);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].rowNumber, 2);
  const { input, invalid } = result.rows[0];
  assert.deepEqual(invalid, []);
  assert.equal(input.priority, 'CRITICAL');
  assert.equal(input.status, 'WAITING_ON_THEM');
  assert.equal(input.dateRaised, '2026-11-20');
  assert.equal(input.dueDate, '2026-12-05');
  assert.equal(input.notes, row[7]);
  assert.equal(input.businessUnit, 'Project');
});
test('Template is blank and has fifteen V9 columns', async () => {
  const bytes = await workbook('Tracker', []);
  assert.deepEqual((await parse(bytes)).rows, []);
  const book = new Workbook();
  await book.xlsx.load(bytes);
  assert.deepEqual(book.worksheets[0].getRow(6).values.slice(1), [
    'Flag',
    'Ref',
    'Action',
    'Task Category',
    'Project',
    'Assigned To',
    'Estimated Hours',
    'Due Date',
    'Priority',
    'Status',
    'Why It Matters',
    'Date Raised',
    'Notes / Update',
    'Drive Link',
    'Created By',
  ]);
});
for (const [value, system, expected] of [
  [1, true, '1904-01-02'],
  [61, false, '1900-03-01'],
  [60, false, ''],
  ['05/12/2026', false, '2026-12-05'],
  ['12/31/2026', false, ''],
  [new Date('2026-12-05T00:00Z'), false, '2026-12-05'],
]) {
  test('Tracker Excel date ' + value, async () => {
    const result = await parse(
      await sample((s, b) => {
        b.properties.date1904 = system;
        s.getCell('F2').value = value;
      }),
    );
    assert.equal(result.rows[0].input.dueDate, expected);
  });
}
test('Tracker rejects formula business fields even with cached results', async () => {
  const data = await parse(
    await sample((s) => {
      s.getCell('C2').value = { formula: '1+1', result: 2 };
    }),
  );
  assert.deepEqual(data.rows[0].invalid, ['action']);
});
for (const [code, edit] of [
  ['EXCEL_HEADERS_MISSING', (s) => (s.getCell('A1').value = 'Unknown')],
  ['EXCEL_DUPLICATE_HEADERS', (s) => (s.getCell('M1').value = 'Owner')],
  [
    'EXCEL_ROW_LIMIT_EXCEEDED',
    (s) => {
      for (let i = 0; i < 1000; i++) s.addRow(['A']);
    },
  ],
]) {
  test('Tracker rejects ' + code, async () => assert.rejects(parse(await sample(edit)), { code }));
}
test('Tracker rejects corrupt, macro and excessively expanded workbooks', async () => {
  await assert.rejects(parse(Buffer.from('bad')), { code: 'INVALID_EXCEL_FILE' });
  const zip = await JSZip.loadAsync(await sample());
  zip.file('xl/vbaProject.bin', 'bad');
  await assert.rejects(parse(await zip.generateAsync({ type: 'nodebuffer' })), {
    code: 'INVALID_EXCEL_FILE',
  });
  zip.remove('xl/vbaProject.bin');
  zip.file('large.xml', Buffer.alloc(24 * 1024 * 1024));
  await assert.rejects(
    parse(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })),
    { code: 'EXCEL_FILE_TOO_LARGE' },
  );
});
test('Owner directory requires exact name or unique email and exports ambiguous names by email', () => {
  const users = ['a', 'b'].map((id) => ({
    id,
    name: 'Partner Rep',
    firstName: 'Partner',
    lastName: 'Rep',
    email: id + '@example.com',
  }));
  const lookup = directory(users);
  assert.equal(lookup.resolve(' partner  REP ').length, 2);
  assert.equal(lookup.resolve('Partner').length, 0);
  assert.deepEqual(lookup.resolve('A@example.com'), [users[0]]);
  assert.equal(lookup.display(users[1]), users[1].email);
});
