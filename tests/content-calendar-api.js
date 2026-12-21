const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
module.exports = async function calendarApi({
  api,
  base,
  admin,
  me,
  source,
  token,
  role,
  path,
  ids,
}) {
  const repo = source.getRepository('ContentCalendar');
  const companyId = (await source.manager.findOneByOrFail('Project', { id: ids[0] })).companyId;
  const project = async () =>
    (
      await api('POST', 'projects', 201, admin, {
        companyId,
        name: 'Calendar ' + crypto.randomUUID(),
      })
    ).data.id;
  const p = await project(),
    second = await project();
  const root = 'projects/' + p,
    route = (id) => 'projects/' + id + '/content-calendar',
    url = route(p);
  const get = async (s = '', status = 200, t = admin) =>
    (await api('GET', url + s, status, t)).data;
  const post = async (body, status = 201, id = p) =>
    (await api('POST', route(id), status, admin, body)).data;
  const patch = async (s, body, status = 200) =>
    (await api('PATCH', url + s, status, admin, body)).data;
  const input = {
    publishDate: '2020-01-15',
    publishTime: '12:30',
    format: 'STATIC',
    focus: '  Full range ',
    headline: "What's your type?",
    caption: 'Hello 🌍\nNext line',
    hashtags: '#One #Two',
  };
  await get('', 401, null);
  const alias = await fetch(base.replace('/api/v1/', '/api/') + url + '/dropdowns', {
    headers: { Authorization: 'Bearer ' + admin },
  });
  assert.equal(alias.status, 200);
  assert.equal((await alias.json()).data.defaultTimezone, 'Europe/London');
  if (token) {
    await get('', 403, token);
    await api('PUT', role + '/permissions', 200, admin, {
      permissionKeys: ['project.content_calendar.view', 'project.content_calendar.create'],
    });
    await api('PUT', path + '/projects', 200, admin, { projectIds: [p] });
    assert.equal((await get('/dropdowns', 200, token)).canReuploadExcel, false);
    for (const suffix of ['/excel/reupload', '/excel/reupload/preview'])
      await api('POST', url + suffix, 403, token);
    await get('/excel/reupload/history', 403, token);
    await api('DELETE', url + '/' + crypto.randomUUID(), 403, token);
    await api('PUT', path + '/projects', 200, admin, { projectIds: [ids[0]] });
    for (const s of ['', '/calendar', '/summary', '/excel/template', '/excel/export'])
      await get(s, 403, token);
    for (const s of ['preview', 'import']) await api('POST', url + '/excel/' + s, 403, token);
  }
  await post(input, 404, crypto.randomUUID());
  const inactive = await project();
  await api('PATCH', 'projects/' + inactive + '/status', 200, admin, { isActive: false });
  await post(input, 409, inactive);
  await api('DELETE', 'projects/' + inactive, 200, admin);
  await post(input, 404, inactive);
  assert.equal((await get('/dropdowns')).statuses.length, 6);
  assert.deepEqual(await get(), []);
  for (const delta of [
    { publishDate: undefined },
    { publishDate: '2025-02-29' },
    { publishTime: '24:00' },
    { format: 'TEXT' },
    { focus: ' ' },
    { headline: '' },
    { status: 'BAD' },
    { link: 'javascript:1' },
    { createdBy: me.id },
    { timezone: 'Unknown/Zone' },
  ])
    await post({ ...input, ...delta }, 400);
  const one = await post(input),
    item = '/' + one.id;
  assert.equal(one.source, 'MANUAL');
  assert.equal(one.createdBy, me.id);
  assert.equal(one.focus, 'Full range');
  assert.equal(one.timezone, 'Europe/London');
  assert.equal(one.caption, input.caption);
  assert.equal(one.publishTime, input.publishTime);
  assert.ok(one.isOverdue && one.canEdit && one.canDelete && one.canReschedule);
  await post({ ...input, headline: "  WHAT'S  your type? " }, 409);
  const two = await post({ ...input, headline: 'Other', format: 'REEL' }),
    other = await post(input, 201, second);
  await get('/' + other.id, 404);
  const future = await post({ ...input, publishDate: '2099-07-10', publishTime: '07:45' });
  assert.equal(future.isOverdue, false);
  assert.equal(future.scheduledAt, '2099-07-10T06:45:00.000Z');
  const list = await api('GET', url + '?page=2&limit=1', 200, admin);
  assert.equal(list.pagination.total, 3);
  assert.equal(list.data.length, 1);
  assert.equal((await get()).at(-1).id, future.id);
  for (const q of ['search=other', 'format=REEL', 'fromDate=2099-01-01', 'isOverdue=false'])
    assert.equal((await get('?' + q)).length, 1);
  assert.equal((await get('?source=MANUAL&platform=INSTAGRAM&status=PLANNED')).length, 3);
  await patch(item, { headline: 'OTHER' }, 409);
  await patch(item, { projectId: second }, 400);
  await patch(item, { createdBy: me.id }, 400);
  const metadata = {
    caption: '=SUM(1,2)',
    hashtags: '#Health\n#Care',
    link: 'https://drive.google.com/file/d/test',
    businessGoal: 'Goals',
    measureAfter7Days: 'Saves',
  };
  const changed = await patch(item, metadata);
  for (const [key, value] of Object.entries(metadata)) assert.equal(changed[key], value);
  assert.equal(changed.updatedBy, me.id);
  assert.equal(changed.createdAt, one.createdAt);
  await patch(
    item + '/reschedule',
    { publishDate: future.publishDate, publishTime: future.publishTime },
    409,
  );
  await patch(item + '/reschedule', { publishDate: input.publishDate, publishTime: '10:10' });
  for (const status of ['IN_PROGRESS', 'READY'])
    assert.equal((await patch(item + '/status', { status })).status, status);
  const published = await patch(item + '/status', {
    status: 'PUBLISHED',
    publishedAt: '2020-12-29T20:00:00Z',
  });
  assert.equal(published.reviewDate, '2021-01-05');
  assert.ok(
    published.isReviewDue &&
      !published.isOverdue &&
      published.canReschedule &&
      published.canChangeStatus,
  );
  assert.equal(
    (await patch(item, { driveLocation: metadata.link })).publishedAt,
    published.publishedAt,
  );
  assert.equal(
    (await patch(item + '/reschedule', { publishDate: input.publishDate, publishTime: '11:00' }))
      .publishedAt,
    published.publishedAt,
  );
  const mixed = { ids: [two.id, other.id], status: 'READY' };
  await patch('/bulk/status', mixed, 404);
  await patch('/bulk/status', { ids: [one.id, two.id], status: 'PLANNED' });
  assert.equal((await get(item)).publishedAt, null);
  await patch(item + '/status', { status: 'PUBLISHED', publishedAt: published.publishedAt });
  assert.equal((await get('/' + two.id)).status, 'PLANNED');
  const summary = await get('/summary');
  assert.equal(summary.totalContent, 3);
  assert.equal(summary.overdue, 1);
  assert.equal(summary.reviewDue, 1);
  assert.equal(summary.upcoming, 1);
  assert.equal(summary.published, 1);
  assert.deepEqual(summary.formats, { static: 2, reel: 1, carousel: 0 });
  for (const dates of ['2020-01-01&toDate=2020-01-31', '2020-01-13&toDate=2020-01-19']) {
    const group = await get('/calendar?fromDate=' + dates);
    assert.equal(group.length, 1);
    assert.equal(group[0].total, 2);
    assert.equal(group[0].contents[0].id, one.id);
    assert.equal(group[0].contents[0].caption, undefined);
  }
  await get('/calendar', 400);
  await get('/calendar?fromDate=2020-01-01&toDate=2020-04-03', 400);
  assert.equal(
    (await patch('/bulk/status', { ids: [two.id, two.id], status: 'CANCELLED' })).updatedCount,
    1,
  );
  assert.equal((await get('/' + two.id)).isOverdue, false);
  await api('DELETE', url + '/bulk/delete', 404, admin, { ids: mixed.ids });
  assert.equal(
    (await api('DELETE', url + '/bulk/delete', 200, admin, { ids: [two.id, future.id] })).data
      .deletedCount,
    2,
  );
  await api('DELETE', url + '/' + two.id, 404, admin);
  assert.equal(
    (await repo.findOneOrFail({ where: { id: two.id }, withDeleted: true })).deletedBy,
    me.id,
  );
  assert.equal((await get()).length, 1);
  await api('PATCH', root, 200, admin, { name: 'Renamed ' + crypto.randomUUID() });
  assert.equal((await get(item)).id, one.id);
  const download = async (s) => {
    const r = await fetch(base + url + '/excel/' + s, {
      headers: { Authorization: 'Bearer ' + admin },
    });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /spreadsheetml/);
    const book = new Workbook();
    await book.xlsx.load(await r.arrayBuffer());
    return book;
  };
  const upload = async (buffer, action = 'preview', options = {}, name = 'calendar.xlsx') => {
    const form = new FormData();
    for (const [key, value] of Object.entries(options)) form.append(key, value);
    form.append('file', new Blob([buffer]), name);
    const r = await fetch(base + url + '/excel/' + action, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + admin },
      body: form,
    });
    return { status: r.status, ...(await r.json()) };
  };
  const book = await download('template'),
    sheet = book.worksheets[0];
  assert.equal(sheet.name, 'Calendar');
  assert.equal(sheet.getCell('B6').value, 'Publish date');
  assert.equal(sheet.getCell('L6').value, 'Drive location');
  assert.equal(sheet.getRow(6).actualCellCount, 11);
  assert.match(sheet.getCell('D7').dataValidation.formulae[0], /Reel/);
  assert.match(sheet.getCell('I7').dataValidation.formulae[0], /Check brief/);
  const row = [
    null,
    'Tue 15 Dec 26',
    0.5,
    'Reel',
    'Full range',
    'Workbook',
    'Business',
    'Saves',
    'Check brief',
    input.caption,
    '#health',
    { text: 'Assets', hyperlink: metadata.link },
  ];
  sheet.getRow(7).values = row;
  sheet.getRow(9).values = row;
  sheet.getRow(10).values = [null, '31/02/2026', 0.5, 'Static', 'Focus', 'Bad'];
  const mixedBook = await book.xlsx.writeBuffer();
  const preview = await upload(mixedBook);
  assert.equal(preview.status, 200, JSON.stringify(preview));
  assert.deepEqual(
    preview.data.preview.map((r) => r.validationStatus),
    ['VALID', 'DUPLICATE', 'INVALID'],
  );
  assert.equal(preview.data.errors[0].rowNumber, 10);
  assert.equal(preview.data.duplicates[0].rowNumber, 9);
  assert.equal(await repo.countBy({ projectId: p }), 1);
  assert.equal((await upload(mixedBook, 'import')).status, 422);
  assert.equal(await repo.countBy({ projectId: p }), 1);
  const result = await upload(mixedBook, 'import', { importMode: 'VALID_ONLY' });
  assert.equal(result.data.importedRows, 1);
  assert.equal(result.data.skippedRows, 2);
  const imported = await repo.findOneByOrFail({ projectId: p, source: 'EXCEL' });
  assert.equal(imported.createdBy, me.id);
  assert.equal(imported.caption, input.caption);
  assert.equal(imported.status, 'CHECK_BRIEF');
  assert.equal(imported.link, metadata.link);
  assert.equal((await upload(mixedBook)).data.duplicateRows, 2);
  assert.equal((await upload(mixedBook, 'import')).status, 422);
  const clean = await download('template');
  clean.worksheets[0].getRow(7).values = row;
  clean.worksheets[0].getCell('F7').value = 'Concurrent';
  const buf = await clean.xlsx.writeBuffer();
  const results = await Promise.all([upload(buf, 'import'), upload(buf, 'import')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 422]);
  assert.equal(await repo.countBy({ projectId: p, headline: 'Concurrent' }), 1);
  const exported = await download('export?format=STATIC&limit=1'),
    out = exported.worksheets[0];
  assert.equal(out.getCell('J7').value, metadata.caption);
  assert.equal(out.getCell('K7').value, metadata.hashtags);
  assert.equal(out.getCell('F8').value, null);
  const back = await upload(await exported.xlsx.writeBuffer(), 'preview', {
    confirmScheduledPublication: 'true',
  });
  assert.equal(back.data.duplicateRows, 1);
  const full = await download('export?limit=1');
  assert.equal(
    (
      await upload(await full.xlsx.writeBuffer(), 'preview', {
        confirmScheduledPublication: 'true',
      })
    ).data.duplicateRows,
    3,
  );
  assert.equal((await upload(buf, 'preview', {}, 'test.xls')).status, 415);
  assert.equal((await upload(Buffer.alloc(0))).status, 400);
  assert.equal((await upload(Buffer.alloc(5242881))).status, 413);
  // A constraint failure in batch two must also roll back the first 75 rows.
  const rollback = await download('template');
  const marker = crypto.randomUUID();
  for (let n = 0; n < 76; n++) {
    const r = rollback.worksheets[0].getRow(n + 7);
    r.values = row;
    r.getCell(6).value = marker + n;
  }
  const constraint = 'cal_test_' + marker.replaceAll('-', '');
  await source.query(
    'ALTER TABLE content_calendars ADD CONSTRAINT ' +
      constraint +
      " CHECK (headline <> '" +
      marker +
      "75')",
  );
  try {
    const failed = await upload(await rollback.xlsx.writeBuffer(), 'import');
    assert.equal(failed.status, 500);
    assert.equal(failed.code, 'EXCEL_IMPORT_FAILED');
    assert.equal(await repo.countBy({ projectId: p, headline: marker + '0' }), 0);
  } finally {
    await source.query('ALTER TABLE content_calendars DROP CONSTRAINT ' + constraint);
  }
  await api('DELETE', route(second) + '/' + other.id, 200, admin);
  assert.equal(
    (await api('GET', 'projects/' + second + '/usage', 200, admin)).data.dependencies
      .contentCalendar,
    1,
  );
  await api('DELETE', 'projects/' + second, 409, admin);
  await api('PATCH', 'projects/' + second + '/status', 409, admin, { isActive: false });
  await post(input, 201, second);
};
