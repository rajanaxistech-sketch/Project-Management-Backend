const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
const JSZip = require('jszip');
require('ts-node/register/transpile-only');
const { parseExcel, workbook } = require('../src/services/content-calendar-excel.service');
const { headers } = require('../src/utils/content-calendar-excel');
const options = { timezone: 'Europe/London', platform: 'INSTAGRAM' };
const parse = (buffer, extra) => parseExcel(buffer, { ...options, ...extra }, 'project', 'actor');
async function sample(edit) {
  const book = new Workbook(),
    sheet = book.addWorksheet('Content Calendar');
  sheet.addRow(Object.values(headers));
  sheet.addRow([
    'Tue 15 Dec 26',
    0.5,
    ' carousel ',
    'Campaign',
    'Launch',
    null,
    null,
    'In Progress',
    '🌿\nSecond line',
    '#health',
    { text: 'Go', hyperlink: 'https://example.com/' },
  ]);
  edit?.(sheet, book);
  return book.xlsx.writeBuffer();
}
test('first row, reordered columns, blank rows, Unicode and hyperlinks', async () => {
  const result = await parse(
    await sample((s) => {
      s.getCell('A1').value = ' UK\nTime ';
      s.getCell('B1').value = 'Publish DATE';
      s.getCell('A2').value = '6:30 PM';
      s.getCell('B2').value = '15/12/2026';
      s.getRow(5).values = [
        new Date('2026-01-01T09:00:00Z'),
        new Date('2026-12-15T00:00:00Z'),
        'Static',
        'Test',
        'Other',
      ];
    }),
  );
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 2);
  const [a, b] = result.rows.map((r) => r.candidate);
  assert.equal(a.status, 'IN_PROGRESS');
  assert.equal(a.format, 'CAROUSEL');
  assert.equal(a.publishTime, '18:30');
  assert.equal(a.caption, '🌿\nSecond line');
  assert.equal(a.link, 'https://example.com/');
  assert.equal(b.status, 'PLANNED');
  assert.equal(b.publishTime, '09:00');
  assert.equal(b.publishDate, '2026-12-15');
});
test('1904 numeric date workbook and first visible matching sheet', async () => {
  const rows = (
    await parse(
      await sample((s, b) => {
        b.properties.date1904 = true;
        s.getCell('A2').value = 1;
        s.name = 'Plan';
        b.addWorksheet('Content Calendar', { state: 'hidden' });
      }),
    )
  ).rows;
  assert.equal(rows[0].candidate.publishDate, '1904-01-02');
});
test('Published Excel rows retain unknown actual time unless confirmed', async () => {
  const data = await sample((s) => {
    s.getCell('H2').value = 'Published';
    s.getCell('A2').value = '2020-03-01';
  });
  const preview = await parse(data);
  assert.equal(preview.warnings.length, 1);
  assert.equal(preview.rows[0].candidate.publishedAt, null);
  const confirmed = await parse(data, { confirmScheduledPublication: 'true' });
  assert.equal(confirmed.rows[0].candidate.publishedAt.toISOString(), '2020-03-01T12:00:00.000Z');
});
test('optional Published at accepts an explicit historical instant or confirmed scheduled time', async () => {
  for (const stamp of ['2020-01-02T09:30:00Z', undefined]) {
    const result = await parse(
      await sample((s) => {
        s.getCell('H2').value = 'Published';
        s.getCell('A2').value = '2020-01-02';
        s.getCell('L1').value = 'Published at';
        s.getCell('L2').value = stamp;
      }),
      { confirmScheduledPublication: 'true' },
    );
    if (stamp)
      assert.equal(result.rows[0].candidate.publishedAt.toISOString(), '2020-01-02T09:30:00.000Z');
    else
      assert.equal(result.rows[0].candidate.publishedAt.toISOString(), '2020-01-02T12:00:00.000Z');
  }
});
test('formula and unsafe hyperlink cells have row errors', async () => {
  const data = await sample((s) => {
    s.getCell('I2').value = { formula: '1+1', result: 2 };
    s.getCell('K2').value = { text: 'Go', hyperlink: 'javascript:alert(1)' };
  });
  const { errors, rows } = await parse(data);
  assert.equal(rows[0].candidate, undefined);
  assert.ok(errors.some((e) => e.code === 'EXCEL_UNSUPPORTED_FORMULA' && e.field === 'caption'));
  assert.ok(errors.some((e) => e.field === 'link'));
});
for (const [code, edit] of [
  ['EXCEL_REQUIRED_COLUMNS_MISSING', (s) => (s.getCell('C1').value = null)],
  ['EXCEL_DUPLICATE_HEADERS', (s) => (s.getCell('L1').value = 'focus')],
  ['EXCEL_HEADERS_NOT_FOUND', (s) => (s.getRow(1).values = [])],
  [
    'EXCEL_ROW_LIMIT_EXCEEDED',
    (s) => {
      for (let n = 3; n <= 1002; n++) s.getCell('E' + n).value = 'Record';
    },
  ],
  ['EXCEL_ROW_LIMIT_EXCEEDED', (s) => (s.getCell('A5000').value = 'Sparse')],
])
  test(code + ' ' + edit.toString().slice(0, 22), async () =>
    assert.rejects(parse(await sample(edit)), { code }),
  );
for (const [name, bytes, code] of [
  ['xl/vbaProject.bin', 'macro', 'INVALID_EXCEL_FILE'],
  ['xl/media/large.dat', Buffer.alloc(25 * 1024 * 1024), 'EXCEL_FILE_TOO_LARGE'],
])
  test('archive rejects ' + name, async () => {
    const zip = await JSZip.loadAsync(await sample());
    zip.file(name, bytes);
    await assert.rejects(
      parse(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })),
      { code },
    );
  });
test('empty template, corrupted and encrypted containers', async () => {
  await assert.rejects(parse(await workbook('Calendar')), { code: 'EXCEL_NO_VALID_RECORDS' });
  for (const b of [Buffer.from('bad'), Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(0)])
    await assert.rejects(parse(b), { code: 'INVALID_EXCEL_FILE' });
});

for (const [status, expected] of [
  ['Planned', 'PLANNED'],
  ['CHECK_BRIEF', 'CHECK_BRIEF'],
  ['In design', 'IN_DESIGN'],
  ['Approved', 'APPROVED'],
  ['scheduled', 'SCHEDULED'],
  ['Published', 'PUBLISHED'],
]) {
  test('Excel status ' + status, async () => {
    const data = await parse(
      await sample((s) => {
        s.getCell('H2').value = status;
      }),
    );
    assert.equal(data.rows[0].candidate.status, expected);
  });
}
for (const alias of ['Link', 'Drive Link', ' Drive   location '])
  test('asset header ' + alias, async () => {
    const data = await parse(
      await sample((s) => {
        s.getCell('K1').value = alias;
        s.getCell('K2').value = ' https://docs.google.com/example?one=1&two=2 ';
      }),
    );
    assert.equal(data.rows[0].candidate.link, 'https://docs.google.com/example?one=1&two=2');
  });
test('Reject ambiguous sheet fallback and duplicate aliases', async () => {
  await assert.rejects(
    parse(
      await sample((s, b) => {
        b.addWorksheet('Campaign').addRow(Object.values(headers));
      }),
    ),
    { code: 'AMBIGUOUS_CALENDAR_WORKSHEET' },
  );
  await assert.rejects(
    parse(
      await sample((s) => {
        s.getCell('L1').value = 'Drive link';
      }),
    ),
    { code: 'EXCEL_DUPLICATE_HEADERS' },
  );
});
test('XLSM discards VBA bytes and ignores supporting worksheets', async () => {
  const zip = await JSZip.loadAsync(
    await sample((s, b) => {
      s.name = 'CALENDAR';
      const other = b.addWorksheet('Results');
      other.addRow(Object.values(headers));
      other.getCell('A2').value = { formula: '1+1', result: 2 };
    }),
  );
  zip.file('xl/vbaProject.bin', Buffer.from('non-executable fixture'));
  const data = await parseExcel(
    await zip.generateAsync({ type: 'nodebuffer' }),
    options,
    'project',
    'actor',
    'example.xlsm',
  );
  assert.equal(data.rows.length, 1);
  assert.deepEqual(data.errors, []);
});
test('V8 macro-free template and literal export round trip', async () => {
  const bytes = await workbook('Example', [
    {
      format: 'REEL',
      status: 'SCHEDULED',
      publishDate: '2027-01-15',
      publishTime: '18:30',
      focus: 'Offer',
      headline: '=1+1',
      caption: 'Line 1\nLine 2',
      hashtags: '#one',
      link: 'https://example.com/',
    },
  ]);
  const b = new Workbook();
  await b.xlsx.load(bytes);
  const s = b.getWorksheet('Calendar');
  assert.equal(
    s.getCell('I7').dataValidation.formulae[0],
    '"Planned,Check brief,In design,Approved,Scheduled,Published"',
  );
  assert.equal(s.getCell('D7').dataValidation.formulae[0], '"Static,Reel,Carousel"');
  assert.equal(s.getRow(6).actualCellCount, 11);
  assert.equal(s.getCell('L6').value, 'Drive location');
  const result = await parse(bytes);
  assert.deepEqual(result.errors, []);
  const row = result.rows[0].candidate;
  assert.equal(row.headline, '=1+1');
  assert.equal(row.caption, 'Line 1\nLine 2');
  assert.equal(row.hashtags, '#one');
  assert.equal(row.link, 'https://example.com/');
  assert.equal(row.publishTime, '18:30');
});
