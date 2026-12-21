const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
const fs = require('node:fs');
const { headers } = require('../src/utils/content-calendar-excel');
async function fixture() {
  const b = new Workbook(),
    s = b.addWorksheet('Calendar');
  s.getRow(6).values = [null, ...Object.values(headers)];
  for (const name of ['Copy', 'Carousels', 'Reels', 'Results'])
    b.addWorksheet(name).getCell('A1').value = { formula: '1+1', result: 2 };
  for (let i = 0; i < 12; i++)
    s.getRow(i + 7).values = [
      null,
      i === 11 ? '15 Jan 2027' : 'Thur 17th Dec 26',
      i === 11 ? '18:30' : '12:30',
      i < 2 ? 'Carousel' : i < 6 ? 'Reel' : 'Static',
      i === 0 ? 'Full range' : i === 11 ? 'Restock offer' : 'Focus',
      'Entry ' + i,
      null,
      null,
      i < 2 ? 'Published' : i < 8 ? 'Planned' : 'Check brief',
      'Line\nTwo',
      '#one',
      i < 2 ? { text: 'Open', hyperlink: 'https://example.com/?a=1&b=2' } : null,
    ];
  return b.xlsx.writeBuffer();
}
module.exports = async function calendarV8({
  api,
  root,
  token,
  p,
  second,
  outside,
  m,
  calendar,
  review,
  db,
  dev,
}) {
  const url = 'projects/' + p.id + '/content-calendar',
    path = url + '/excel/reupload';
  const original = process.env.CALENDAR_XLSM;
  const bytes = original ? fs.readFileSync(original) : await fixture();
  const upload = async (
    action = 'reupload/preview',
    fields = {},
    buffer = bytes,
    actor = token,
    target = url,
  ) => {
    const body = new FormData();
    body.append('file', new Blob([buffer]), original ? 'calendar.xlsm' : 'calendar.xlsx');
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    const res = await fetch(root + target + '/excel/' + action, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + actor, 'X-Forwarded-Proto': 'https' },
      body,
    });
    return { http: res.status, ...(await res.json()) };
  };
  const get = (route) => api('GET', route);
  const patch = (route, body) => api('PATCH', route, body);
  const item = url + '/' + calendar.id;
  assert.equal((await get(url + '/dropdowns')).canReuploadExcel, true);
  assert.equal((await upload('reupload/preview', {}, bytes, dev.token)).http, 403);
  const link = 'https://example.com/?id=1&x=2';
  await api('PATCH', item, { driveLocation: link, link: null }, 400);
  assert.equal((await patch(item, { driveLocation: ' ' + link + ' ' })).link, link);
  const pub = await patch(item + '/status', {
    status: 'PUBLISHED',
    publishedAt: '2020-01-01T00:00:00Z',
  });
  assert.ok(pub.canChangeStatus && pub.canReschedule && pub.isReviewDue);
  const metadata = {
    caption: 'New',
    headline: 'New headline',
    hashtags: '#health',
    businessGoal: 'Awareness',
    measureAfter7Days: 'Saves',
    focus: 'Range',
    format: 'REEL',
    driveLocation: link + '#updated',
  };
  const edited = await patch(item, metadata);
  for (const [key, value] of Object.entries(metadata)) assert.equal(edited[key], value);
  assert.equal(edited.publishedAt, pub.publishedAt);
  assert.equal((await get(item)).driveLocation, metadata.driveLocation);
  assert.equal((await get(url))[0].driveLocation, metadata.driveLocation);
  assert.equal((await get(url + '/summary')).reviewDue, 1);
  assert.equal(
    (await patch(item + '/reschedule', { publishDate: '2020-07-01', publishTime: '10:00' }))
      .publishedAt,
    pub.publishedAt,
  );
  for (const status of ['PLANNED', 'CHECK_BRIEF', 'IN_DESIGN', 'APPROVED', 'SCHEDULED']) {
    const row = await patch(item + '/status', { status });
    assert.equal(row.status, status);
    assert.equal(row.publishedAt, null);
    assert.equal(row.reviewDate, null);
    assert.ok(row.isOverdue);
    const dash = (await get('dashboard/content-calendar?projectId=' + p.id)).content;
    const key = status.toLowerCase().replace(/_./g, (s) => s[1].toUpperCase());
    assert.equal(dash[key], 1);
    assert.equal((await get(url + '/summary'))[key], 1);
    await patch(url + '/bulk/status', { ids: [calendar.id], status: 'PUBLISHED' });
  }
  assert.notEqual((await get(item)).publishedAt, pub.publishedAt);
  assert.ok(
    await m.existsBy('CalendarEvent', {
      contentId: calendar.id,
      previousPublication: new Date(pub.publishedAt),
    }),
  );
  const input = {
    publishDate: '2020-01-01',
    publishTime: '11:00',
    format: 'STATIC',
    headline: 'Preserved',
    focus: 'Example',
  };
  for (const project of [second, outside])
    await api('POST', 'projects/' + project.id + '/content-calendar', input, 201);
  const deleted = await api('POST', url, input, 201);
  await api('DELETE', url + '/' + deleted.id);
  const imported = await upload('import');
  assert.equal(imported.http, 200, JSON.stringify(imported.data?.errors));
  assert.equal(imported.data.importedRows, 12);
  assert.equal((await upload()).data.validRecords, 12);
  assert.equal((await upload('preview')).data.duplicateRows, 12);
  for (let i = 0; i < 12; i++) await api('POST', url, { ...input, headline: 'Manual ' + i }, 201);
  const preview = async () => {
    const r = await upload();
    assert.equal(r.http, 200, r.message);
    return r.data;
  };
  const first = await preview();
  assert.equal(first.existingRecords, 25);
  assert.equal(first.existingPublishedRecords, 3);
  assert.equal(first.pendingApprovalsAffected, 1);
  assert.equal(first.incomingRecords, 12);
  assert.equal(first.warnings.length, 2);
  assert.equal(first.statusSummary.published, 2);
  assert.equal(first.statusSummary.planned, 6);
  assert.equal(first.statusSummary.checkBrief, 4);
  assert.deepEqual(first.formatSummary, { static: 6, reel: 4, carousel: 2 });
  assert.equal(first.preview.filter((r) => r.driveLocation).length, 2);
  for (const [i, date, time, focus] of [
    [0, '2026-12-17', '12:30', 'Full range'],
    [11, '2027-01-15', '18:30', 'Restock offer'],
  ]) {
    const r = first.preview[i];
    assert.equal(r.publishDate, date);
    assert.equal(r.publishTime, time);
    assert.equal(r.focus, focus);
  }
  const confirm = (previewToken, extra = {}, buffer) =>
    upload('reupload', { previewToken, confirmReplacement: 'true', ...extra }, buffer);
  assert.equal((await upload('reupload', { previewToken: first.previewToken })).http, 400);
  assert.equal((await upload('reupload', { confirmReplacement: 'true' })).http, 400);
  for (const fields of [{ confirmReplacement: 'false' }, { importMode: 'VALID_ONLY' }])
    assert.equal((await confirm(first.previewToken, fields)).http, 400);
  assert.equal((await confirm(first.previewToken, { timezone: 'UTC' })).http, 409);
  assert.equal(
    (
      await upload(
        'reupload',
        { confirmReplacement: 'true', previewToken: first.previewToken },
        bytes,
        token,
        'projects/' + outside.id + '/content-calendar',
      )
    ).http,
    409,
  );
  const invalid = await fixture();
  const invalidBook = new Workbook();
  await invalidBook.xlsx.load(invalid);
  invalidBook.worksheets[0].getCell('I7').value = 'unknown';
  const invalidReport = (await upload('reupload/preview', {}, await invalidBook.xlsx.writeBuffer()))
    .data;
  assert.equal(invalidReport.canReupload, false);
  assert.equal(invalidReport.invalidRecords, 1);
  assert.equal(invalidReport.errors[0].rowNumber, 7);
  const different = await fixture();
  const changed = new Workbook();
  await changed.xlsx.load(different);
  changed.worksheets[0].getCell('F7').value = 'Changed';
  assert.equal(
    (await confirm(first.previewToken, {}, await changed.xlsx.writeBuffer())).code,
    'CONTENT_CALENDAR_FILE_MISMATCH',
  );
  changed.worksheets[0].getCell('F7').value = 'Entry 1';
  const bad = (await upload('reupload/preview', {}, await changed.xlsx.writeBuffer())).data;
  assert.equal(bad.canReupload, false);
  assert.equal(bad.previewToken, null);
  assert.equal(bad.duplicateRows, 1);
  await patch(item, { caption: 'Intervening change' });
  assert.equal((await confirm(first.previewToken)).code, 'CONTENT_CALENDAR_PREVIEW_OUTDATED');
  const pendingPreview = await preview();
  const formal = await api(
    'POST',
    'approvals',
    {
      projectId: p.id,
      resourceId: calendar.id,
      requestType: 'CALENDAR_CHECK',
      module: 'CONTENT_CALENDAR',
    },
    201,
  );
  await patch('approvals/' + formal.id + '/approve', {});
  assert.equal(
    (await confirm(pendingPreview.previewToken)).code,
    'CONTENT_CALENDAR_PREVIEW_OUTDATED',
  );
  const ready = await preview();
  const clock = Date.now;
  try {
    Date.now = () => clock() + 16 * 60 * 1000;
    assert.equal((await confirm(ready.previewToken)).code, 'CONTENT_CALENDAR_PREVIEW_EXPIRED');
  } finally {
    Date.now = clock;
  }

  await m.query(
    "ALTER TABLE content_calendar_events ADD CONSTRAINT v8_rollback CHECK (batch_id IS NULL OR action <> 'IMPORT')",
  );
  try {
    assert.equal((await confirm(ready.previewToken)).code, 'CONTENT_CALENDAR_REUPLOAD_FAILED');
    assert.equal((await get(url + '/summary')).totalContent, 25);
    assert.equal((await get(item)).caption, 'Intervening change');
    assert.equal((await get('approvals/' + review.id)).status, 'PENDING');
    assert.deepEqual(await get(path + '/history?status=SUCCESS'), []);
    assert.equal((await get(path + '/history?status=FAILED'))[0].archivedRecords, 0);
  } finally {
    await m.query('ALTER TABLE content_calendar_events DROP CONSTRAINT v8_rollback');
  }
  const results = db
    ? [await confirm(ready.previewToken), await confirm(ready.previewToken)]
    : await Promise.all([confirm(ready.previewToken), confirm(ready.previewToken)]);
  assert.deepEqual(
    results.map((r) => r.http).sort(),
    [200, 409],
    JSON.stringify(results.map((r) => r.code)),
  );
  const batch = results.find((r) => r.http === 200).data;
  assert.equal(batch.archivedRecords, 25);
  assert.equal(batch.finalActiveRecords, 12);
  assert.equal((await get(path + '/history?status=SUCCESS'))[0].id, batch.reuploadId);
  assert.equal((await get(path + '/history/' + batch.reuploadId)).withdrawnApprovals, 1);
  assert.equal((await m.findOneByOrFail('Approval', { id: formal.id })).status, 'APPROVED');
  assert.equal((await m.findOneByOrFail('Approval', { id: review.id })).status, 'WITHDRAWN');
  assert.equal(await m.countBy('Approval', { projectId: p.id, module: 'CONTENT_CALENDAR' }), 2);
  assert.equal(
    (await get('approvals/summary?projectId=' + p.id + '&module=CONTENT_CALENDAR')).length,
    0,
  );
  assert.equal(await m.countBy('CalendarEvent', { batchId: batch.id, contentId: deleted.id }), 0);
  await api('PATCH', 'approvals/' + review.id + '/approve', {}, 404);
  assert.equal((await get(url + '/summary')).totalContent, 12);
  const dashboard = (await get('dashboard/content-calendar?projectId=' + p.id)).content;
  assert.equal(dashboard.total, 12);
  assert.equal(dashboard.published, 2);
  assert.equal(dashboard.pending, 10);
  assert.equal(dashboard.reviewDue, 0);
  for (const project of [second, outside])
    assert.equal(
      (await get('projects/' + project.id + '/content-calendar/summary')).totalContent,
      1,
    );
  assert.equal(await m.countBy('CalendarEvent', { batchId: batch.id, action: 'ARCHIVE' }), 25);
  assert.equal(await m.countBy('CalendarEvent', { batchId: batch.id, action: 'IMPORT' }), 12);
  assert.equal((await get(url + '?status=PUBLISHED'))[0].publishedAt, null);
};
