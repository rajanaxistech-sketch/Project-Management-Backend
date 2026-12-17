const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
module.exports = async function trackerApi({
  api,
  base,
  admin,
  me,
  source,
  token,
  role,
  path,
  user,
  createdId,
}) {
  const project = async () =>
    (await api('POST', 'projects', 201, admin, { name: 'Tracker ' + crypto.randomUUID() })).data;
  const p = await project(),
    other = await project(),
    empty = await project();
  const route = (id) => 'projects/' + id + '/action-tracker',
    url = route(p.id);
  const call = async (method, s, body, status = 200, t = admin) =>
    (await api(method, url + s, status, t, body)).data;
  const get = (s = '', status = 200, t = admin) => call('GET', s, undefined, status, t);
  const patch = (s, b, status) => call('PATCH', s, b, status);
  const config = { trackerName: 'Follow ups', trackerOwnerId: me.id };
  const items = source.getRepository('ActionTrackerItem');
  await get('', 401, null);
  await get('', 403, token);
  await api('PUT', role + '/permissions', 200, admin, {
    permissionKeys: ['project.action_tracker.view'],
  });
  await api('PUT', path + '/projects', 200, admin, { projectIds: [p.id] });
  await get('', 200, token);
  await call('POST', '', {}, 403, token);
  assert.deepEqual(await get(), []);
  assert.deepEqual(await get('/settings'), {
    projectId: p.id,
    trackerName: p.name + ' Action Tracker',
    trackerOwner: null,
  });
  assert.equal(await source.getRepository('ActionTrackerSetting').countBy({ projectId: p.id }), 0);
  await api('PUT', route(empty.id) + '/settings', 200, admin, config);
  await api('DELETE', 'projects/' + empty.id, 200, admin);
  for (const id of [crypto.randomUUID(), createdId])
    await call('PUT', '/settings', { ...config, trackerOwnerId: id }, 400);
  await api('PUT', route(other.id) + '/settings', 400, admin, {
    ...config,
    trackerOwnerId: user.id,
  });
  await call('PUT', '/settings', config);
  const updated = await call('PUT', '/settings', {
    trackerName: 'Revised',
    trackerOwnerId: user.id,
  });
  assert.equal(updated.trackerOwner.id, user.id);
  assert.equal(updated.trackerName, 'Revised');
  await call('PUT', '/settings', config);
  assert.equal(await source.getRepository('ActionTrackerSetting').countBy({ projectId: p.id }), 1);
  const input = {
    action: 'Obtain quotation',
    person: 'Supplier',
    ownerId: me.id,
    priority: 'HIGH',
    dueDate: '2020-12-05',
    dateRaised: '2020-11-12',
    notes: 'First update',
  };
  const post = (delta = {}, status = 201) => call('POST', '', { ...input, ...delta }, status);
  for (const delta of [
    { action: ' ' },
    { person: '' },
    { ownerId: undefined },
    { ownerId: createdId },
    { ownerId: crypto.randomUUID() },
    { dateRaised: '2999-01-01' },
    { dueDate: '2020-02-30' },
    { dueDate: '2020-11-11' },
    { priority: 'bad' },
    { status: 'bad' },
    { flag: 'OVERDUE' },
  ])
    await post(delta, 400);
  const one = await post(),
    id = '/' + one.id;
  assert.equal(one.referenceNo, 'ACT-0001');
  assert.equal(one.status, 'NOT_STARTED');
  assert.equal(one.source, 'MANUAL');
  assert.equal(one.createdBy, me.id);
  assert.equal(one.latestUpdate, input.notes);
  assert.equal(one.dueDate, input.dueDate);
  assert.equal(one.dateRaised, input.dateRaised);
  assert.equal(one.flag, 'OVERDUE');
  const two = await post({
    referenceNo: ' act-0003 ',
    action: 'Second',
    status: 'WAITING_ON_THEM',
    priority: 'CRITICAL',
  });
  assert.equal(two.referenceNo, 'ACT-0003');
  for (const referenceNo of ['ACT-0003', 'act-0003']) await post({ referenceNo }, 409);
  const foreign = (
    await api('POST', route(other.id), 201, admin, { ...input, referenceNo: two.referenceNo })
  ).data;
  await api('POST', route(other.id), 400, admin, { ...input, ownerId: user.id });
  for (const suffix of ['', '/updates']) await get('/' + foreign.id + suffix, 404);
  const many = await Promise.all(
    [1, 2, 3].map((i) =>
      post({ action: 'Concurrent ' + i, dueDate: '2099-02-09', priority: 'LOW' }),
    ),
  );
  assert.equal(new Set(many.map((x) => x.referenceNo)).size, 3);
  assert.ok(!many.some((x) => x.referenceNo === two.referenceNo));
  assert.equal((await get('?page=2&limit=2')).length, 2);
  for (const [filter, count] of Object.entries({
    'search=ACT-0001': 1,
    'search=quotation': 1,
    'person=Supplier': 5,
    ['ownerId=' + me.id]: 5,
    'priority=HIGH': 1,
    'status=NOT_STARTED': 4,
    'flag=OVERDUE': 2,
    'dueFrom=2020-01-01&dueTo=2020-12-31': 2,
    'raisedFrom=2020-11-12&raisedTo=2020-11-12': 5,
    'assignedToMe=true': 5,
    'status=WAITING_ON_THEM': 1,
    'search=first%20update': 5,
    'source=EXCEL': 0,
  }))
    assert.equal((await get('?' + filter)).length, count, filter);
  assert.equal((await get('?sortBy=priority&sortOrder=DESC'))[0].id, two.id);
  assert.equal((await get())[0].id, two.id);
  const summary = await get('/summary?person=Supplier');
  assert.equal(summary.overdue, 2);
  assert.equal(summary.waitingOnThem, 1);
  assert.equal(summary.priorities.low, 3);
  const options = await get('/dropdowns');
  assert.equal(options.statuses.length, 7);
  assert.equal(options.flags.length, 6);
  assert.equal(options.owners.length, 2);
  for (const key of [
    'projectId',
    'referenceNo',
    'source',
    'createdAt',
    'flag',
    'status',
    'ownerId',
    'dueDate',
  ])
    await patch(id, { [key]: one[key] }, 400);
  const changes = {
    action: 'Updated',
    person: 'Customer',
    priority: 'MEDIUM',
    businessUnit: 'Unit',
    whyItMatters: 'Budget',
  };
  const edited = await patch(id, changes);
  for (const k in changes) assert.equal(edited[k], changes[k]);
  await patch(id + '/due-date', { dueDate: '2019-01-01' }, 400);
  assert.equal(
    (await patch(id + '/due-date', { dueDate: '2099-01-01', notes: 'Deferred' })).flag,
    'ON_TRACK',
  );
  const assigned = await patch(id + '/assign', { ownerId: user.id });
  assert.equal(assigned.owner.id, user.id);
  assert.equal(assigned.referenceNo, one.referenceNo);
  assert.equal(assigned.updateCount, 2);
  for (const status of [
    'IN_PROGRESS',
    'WAITING_ON_THEM',
    'WAITING_ON_US',
    'ON_HOLD',
    'COMPLETED',
    'NOT_STARTED',
    'CANCELLED',
  ]) {
    const changed = await patch(id + '/status', { status, notes: status });
    assert.equal(changed.status, status);
    assert.equal(!!changed.completedAt, status === 'COMPLETED');
    assert.equal(changed.latestUpdate, status);
  }
  await call('POST', id + '/updates', { notes: '  ' }, 400);
  for (const notes of ['Progress', 'Final update'])
    await call('POST', id + '/updates', { notes }, 201);
  const history = await get(id + '/updates?limit=2');
  assert.deepEqual(
    history.map((x) => x.notes),
    ['Final update', 'Progress'],
  );
  assert.ok(history[0].createdAt);
  assert.equal(history[0].createdBy.id, me.id);
  assert.equal((await get('?search=Final%20update'))[0].latestUpdate, 'Final update');
  const ids = many.map((x) => x.id);
  await patch('/bulk/status', { ids: [...ids, foreign.id], status: 'COMPLETED' }, 404);
  await patch('/bulk/assign', { ids: [...ids, foreign.id], ownerId: user.id }, 404);
  await call('DELETE', '/bulk/delete', { ids: [...ids, foreign.id] }, 404);
  assert.equal((await get('/' + ids[0])).status, 'NOT_STARTED');
  assert.equal(
    (await patch('/bulk/status', { ids: [...ids, ids[0]], status: 'COMPLETED' })).updatedCount,
    3,
  );
  assert.equal((await patch('/bulk/assign', { ids, ownerId: user.id })).updatedCount, 3);
  assert.equal((await get('/' + ids[0])).owner.id, user.id);
  assert.ok((await get('/' + ids[0])).completedAt);
  assert.equal((await call('DELETE', '/bulk/delete', { ids })).deletedCount, 3);
  await call('DELETE', id);
  await call('DELETE', id, undefined, 404);
  await post({ referenceNo: one.referenceNo }, 409);
  assert.equal(
    (await items.findOne({ where: { id: one.id }, withDeleted: true })).deletedBy,
    me.id,
  );
  assert.equal(await source.getRepository('ActionTrackerUpdate').countBy({ actionId: one.id }), 11);
  assert.equal((await get()).length, 1);
  await api('PATCH', 'projects/' + p.id, 200, admin, { name: 'Renamed ' + p.id });
  assert.ok((await get('/' + two.id)).businessUnit.startsWith('Renamed'));
  await api('PUT', path + '/projects', 200, admin, { projectIds: [] });
  for (const suffix of ['', '/excel/export', '/settings', '/summary'])
    await get(suffix, 403, token);
  await api('DELETE', 'projects/' + p.id, 409, admin);
  await api('PATCH', 'projects/' + p.id + '/status', 409, admin, { isActive: false });
  await api('DELETE', route(other.id) + '/' + foreign.id, 200, admin);
  await api('DELETE', 'projects/' + other.id, 409, admin);
  const headers = { Authorization: 'Bearer ' + admin };
  async function download(s) {
    const r = await fetch(base + url + '/excel/' + s, { headers });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /spreadsheetml/);
    const book = new Workbook();
    await book.xlsx.load(await r.arrayBuffer());
    return book;
  }
  async function upload(bytes, method = 'preview', mode, filename = 'test.xlsx') {
    const body = new FormData();
    body.append('file', new Blob([bytes]), filename);
    if (mode) body.append('importMode', mode);
    const r = await fetch(base + url + '/excel/' + method, { method: 'POST', headers, body });
    return { status: r.status, ...(await r.json()) };
  }
  assert.equal((await upload('bad')).status, 400);
  assert.equal((await upload('bad', 'preview', null, 'test.xlsm')).status, 415);
  assert.equal((await upload(Buffer.alloc(5242881))).status, 413);
  const book = await download('template'),
    sheet = book.getWorksheet('Action Tracker');
  assert.equal(sheet.getCell('B2').text, config.trackerName);
  assert.equal(sheet.getCell('B3').text, me.name);
  assert.equal(sheet.getRow(6).cellCount, 12);
  for (const col of ['F', 'H', 'I'])
    assert.equal(sheet.getCell(col + '7').dataValidation.type, 'list');
  assert.equal(sheet.getCell('G7').numFmt, 'dd mmm yyyy');
  sheet.getCell('B2').value = 'Different';
  const row = [
    'COMPLETED',
    '',
    '=2+2',
    'Other project',
    'External',
    me.name,
    '05 Dec 2020',
    'Critical',
    'Waiting on them',
    'Reason',
    '12 Nov 2020',
    'Initial',
  ];
  sheet.getRow(7).values = row;
  sheet.getRow(8).values = row.map((v, i) =>
    i === 1 ? 'EXAMPLE' : i === 11 ? 'DELETE THIS ROW' : v,
  );
  sheet.getRow(9).values = row.map((v, i) => (i === 5 ? 'Nobody' : v));
  sheet.getRow(10).values = row.map((v, i) => (i === 1 ? 'act-0003' : v));
  sheet.getRow(11).values = row.map((v, i) => (i === 1 ? 'ACT-0003' : v));
  sheet.getRow(12).values = row.map((v, i) => (i === 5 ? 'Updated' : v));
  sheet.getRow(13).values = row.map((v, i) => (i === 2 ? { formula: '2+2', result: 4 } : v));
  sheet.getRow(14).values = row;
  const mixed = await book.xlsx.writeBuffer();
  const preview = await upload(mixed);
  assert.equal(preview.status, 200, preview.message);
  assert.deepEqual(
    ['validRows', 'invalidRows', 'duplicateRows', 'skippedExampleRows'].map((k) => preview.data[k]),
    [1, 3, 3, 1],
  );
  assert.equal(preview.data.errors[0].rowNumber, 9);
  assert.equal(preview.data.errors.find((e) => e.rowNumber === 12).code, 'OWNER_NOT_FOUND');
  assert.equal(preview.data.duplicates.at(-1).match.rowNumber, 7);
  assert.equal((await get()).length, 1);
  assert.equal(preview.data.preview[0].flag, 'OVERDUE');
  assert.equal(preview.data.warnings.length, 1);
  assert.equal((await upload(mixed, 'import')).status, 422);
  assert.equal((await get()).length, 1);
  const result = await upload(mixed, 'import', 'VALID_ONLY');
  assert.equal(result.status, 200, result.message);
  assert.equal(result.data.importedRows, 1);
  assert.equal(result.data.generatedReferences, 1);
  assert.equal((await upload(mixed, 'import', 'VALID_ONLY')).status, 422);
  const [imported] = await get('?source=EXCEL');
  assert.equal(imported.projectId, p.id);
  assert.equal(imported.latestUpdate, 'Initial');
  assert.equal((await get('/settings')).trackerName, config.trackerName);
  await call('POST', '/' + imported.id + '/updates', { notes: 'Latest' }, 201);
  const exported = await download('export?source=EXCEL'),
    out = exported.worksheets[0];
  assert.equal(out.rowCount, 7);
  assert.equal(out.getCell('C7').value, '=2+2');
  assert.equal(out.getCell('L7').value, 'Latest');
  assert.equal(out.getCell('A7').text, 'OVERDUE');
  assert.equal((await upload(await exported.xlsx.writeBuffer())).data.duplicateRows, 1);
  const simple = new Workbook(),
    s = simple.addWorksheet('Simple');
  s.addRow(sheet.getRow(6).values.slice(1));
  s.addRow(
    row.map((v, i) =>
      i === 2 ? 'Concurrent import' : i === 5 ? me.email : i === 8 ? 'Completed' : v,
    ),
  );
  const bytes = await simple.xlsx.writeBuffer();
  const concurrent = await Promise.all([upload(bytes, 'import'), upload(bytes, 'import')]);
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [200, 422]);
  assert.equal((await get('?status=COMPLETED'))[0].completedAt, null);
  await source.query(
    "ALTER TABLE action_tracker_updates ADD CONSTRAINT tracker_test_fail CHECK (notes <> 'rollback')",
  );
  try {
    s.getCell('C2').value = 'Must roll back';
    s.getCell('L2').value = 'rollback';
    assert.equal((await upload(await simple.xlsx.writeBuffer(), 'import')).status, 500);
    assert.equal((await get('?search=Must%20roll')).length, 0);
    await patch('/' + two.id + '/status', { status: 'COMPLETED', notes: 'rollback' }, 500);
    assert.equal((await get('/' + two.id)).status, 'WAITING_ON_THEM');
  } finally {
    await source.query('ALTER TABLE action_tracker_updates DROP CONSTRAINT tracker_test_fail');
  }
};
