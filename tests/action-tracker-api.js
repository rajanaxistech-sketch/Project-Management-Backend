const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
module.exports = async function trackerApi({ source, base, admin, password }) {
  const m = source.manager;
  async function http(method, url, token, body, status = 200, binary = false) {
    const form = body instanceof FormData;
    const r = await fetch(base + url, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(form ? {} : { 'Content-Type': 'application/json' }),
      },
      body: form ? body : JSON.stringify(body),
    });
    if (binary && r.ok) return Buffer.from(await r.arrayBuffer());
    const json = await r.json();
    assert.equal(r.status, status, method + ' ' + url + ' ' + JSON.stringify(json).slice(0, 500));
    return r.ok ? json.data : json;
  }
  const companyId = (await m.find('Company'))[0].id;
  const project = async () =>
    (
      await http(
        'POST',
        'projects',
        admin,
        { companyId, name: 'Tracker ' + crypto.randomUUID() },
        201,
      )
    ).id;
  const pid = await project(),
    other = await project(),
    path = 'projects/' + pid + '/action-tracker';
  const grant = async (role) => {
    for (const action of ['view', 'edit', 'create', 'delete', 'change_status', 'work']) {
      const permission = await m.findOneByOrFail('Permission', {
        key: 'project.action_tracker.' + action,
      });
      const row = { roleId: role.id, permissionId: permission.id };
      if (!(await m.existsBy('RolePermission', row))) await m.insert('RolePermission', row);
    }
  };
  async function member(seedKey, name) {
    const role = seedKey
      ? await m.findOneByOrFail('Role', { seedKey })
      : await m.save('Role', { name: 'Custom ' + crypto.randomUUID() });
    await grant(role);
    const email = crypto.randomUUID() + '@example.com';
    const u = await m.save('User', {
      role,
      ...(seedKey === 'client' ? { companyId, restrictProjects: true } : {}),
      name,
      firstName: name,
      email,
      password: await require('bcrypt').hash(password, 4),
    });
    await m.insert('UserProject', { projectId: pid, userId: u.id });
    return { id: u.id, token: (await http('POST', 'auth/login', '', { email, password })).token };
  }
  const client = await member('client', 'Client A'),
    second = await member('client', 'Client B'),
    dev = await member('developer', 'Dev'),
    alt = await member(null, 'Other');
  const C = client.token,
    E = dev.token,
    A = admin;
  const get = (s = '', t = A, n = 200) => http('GET', path + s, t, undefined, n);
  const patch = (s, b, t = A, n = 200) => http('PATCH', path + s, t, b, n);
  const post = (s, b, t = C, n = 201) => http('POST', path + s, t, b, n);
  const del = (s, t = A, n = 200, b) => http('DELETE', path + s, t, b, n);
  await get('', null, 401);
  await http('GET', 'projects/' + other + '/action-tracker', C, undefined, 403);
  await get('/dropdowns', C);
  await get('/settings');
  await http('PUT', path + '/settings', A, { trackerName: 'Tracker', trackerOwnerId: dev.id });
  await get('/settings', C, 403);
  const assignees = await get('/assignees');
  assert.ok(assignees.some((u) => u.id === dev.id));
  assert.ok(assignees.some((u) => u.id === alt.id));
  assert.ok(assignees.some((u) => u.id === client.id));
  assert.ok(assignees.some((u) => u.role === 'Super Admin'));
  assert.equal((await get('/assignees?search=Dev'))[0].id, dev.id);
  const input = { action: 'Landing' };
  const assignment = {
    assignedTo: dev.id,
    priority: 'HIGH',
    estimatedHours: 1.25,
    dueDate: '2099-05-10',
  };
  const a = await post('', input),
    id = '/' + a.id;
  assert.equal(a.createdBy.id, client.id);
  assert.equal(a.status, 'NOT_STARTED');
  assert.equal(a.assignedTo, null);
  assert.equal(a.flag, null);
  assert.equal(a.referenceNo, 'ACT-0001');
  assert.ok(a.dateRaised);
  assert.equal(a.estimatedHours, null);
  for (const key of ['assignedTo', 'estimatedHours'])
    await post('', { ...input, [key]: assignment[key] }, C, 403);
  for (const delta of [
    { projectId: other },
    { ownerId: dev.id },
    { status: 'COMPLETED' },
    { driveLink: 'ftp://test' },
    { action: ' ' },
  ])
    await post('', { ...input, ...delta }, C, 400);
  await get(id, second.token, 404);
  await del(id, second.token, 404);
  await patch(id, input, second.token, 404);
  const tmp = await post('', { ...input, priority: 'LOW', dueDate: assignment.dueDate });
  await del('/' + tmp.id, C);
  await get('/' + tmp.id, C, 404);
  await patch(id, { action: 'Updated', driveLink: 'https://drive.google.com/' }, C);
  const proposal = { requestReason: 'More fields', proposedChanges: { action: 'Revised' } };
  const submit = (n = 201, b = proposal) => post(id + '/retask-requests', b, C, n);
  await submit(409);
  await patch(id + '/status', { status: 'COMPLETED' }, A, 409);
  for (const key of Object.keys(assignment))
    await patch(id + '/assign', { ...assignment, [key]: undefined }, A, 400);
  for (const assignedTo of [client.id, crypto.randomUUID()])
    await patch(id + '/assign', { ...assignment, assignedTo }, A, 400);
  await m.update('User', alt.id, { isActive: false });
  await patch(id + '/assign', { ...assignment, assignedTo: alt.id }, A, 400);
  await m.update('User', alt.id, { isActive: true });
  const assigned = await patch(id + '/assign', assignment);
  assert.ok(assigned.firstAssignedAt && assigned.assignedBy && assigned.assignedAt);
  assert.equal((await get(id, C)).estimatedHours, 1.25);
  assert.equal((await patch(id, input, C, 403)).code, 'RETASK_APPROVAL_REQUIRED');
  assert.equal((await del(id, C, 403)).code, 'ASSIGNED_ACTION_DELETE_RESTRICTED');
  await patch(id, input, E, 403);
  await del(id, E, 403);
  await patch(id + '/assign', assignment, E, 403);
  await get(id, alt.token, 404);
  for (const status of ['IN_PROGRESS', 'WAITING_ON_THEM', 'WAITING_ON_US', 'ON_HOLD'])
    await patch(id + '/status', { status }, E);
  await post(id + '/updates', { notes: 'Public', visibility: 'CLIENT_VISIBLE' }, E);
  await post(id + '/updates', { notes: 'secret' }, E);
  assert.equal((await get(id + '/updates', E)).length, 2);
  assert.equal((await get(id + '/updates', C)).length, 1);
  assert.equal((await get(id, C)).latestUpdate, 'Public');
  assert.equal((await get(id, C)).updateCount, 1);
  assert.equal((await get('?search=secret', C)).length, 0);
  assert.equal((await get('?search=Public', C)).length, 1);
  assert.equal(
    (await get(id + '/history', C)).filter((e) => e.eventType === 'UPDATE_ADDED').length,
    1,
  );
  await patch(id + '/estimation', { estimatedHours: 2.35 });
  await patch(id + '/due-date', { dueDate: '2099-06-01' });
  assert.equal((await get('/summary', C)).totalEstimatedHours, 2.35);
  await submit(400, { ...proposal, proposedChanges: { action: 'Updated' } });
  await submit(400, { ...proposal, proposedChanges: { status: 'COMPLETED' } });
  const req = await submit(),
    url = '/retask-requests/' + req.id;
  assert.equal(req.originalData.action, 'Updated');
  await submit(409);
  assert.equal((await get('/retask-requests?status=PENDING')).length, 1);
  await get(url, E, 403);
  assert.equal((await get(url, C)).status, 'PENDING');
  assert.equal((await get(id, C)).action, 'Updated');
  assert.equal((await get('?hasPendingRetask=true', C)).length, 1);
  await patch(url + '/withdraw', {}, C);
  await patch(url + '/approve', {}, A, 409);
  const again = async () => '/retask-requests/' + (await submit()).id;
  const rejected = await again();
  await patch(rejected + '/reject', {}, A, 400);
  await patch(rejected + '/reject', { reviewRemarks: 'Declined' });
  const conflict = await again();
  await patch(id + '/estimation', { estimatedHours: 3 });
  assert.equal((await patch(conflict + '/approve', {}, A, 409)).code, 'RETASK_REVIEW_CONFLICT');
  await patch(conflict + '/withdraw', {}, C);
  const approved = await again();
  await patch(approved + '/approve', { assignedTo: client.id }, A, 400);
  assert.equal((await get(approved)).status, 'PENDING');
  await patch(approved + '/approve', { ...assignment, assignedTo: alt.id });
  await patch(approved + '/reject', { reviewRemarks: 'Late' }, A, 409);
  await get(id, E, 404);
  assert.equal((await get(id, C)).action, 'Revised');
  assert.equal((await get(id, C)).firstAssignedAt, assigned.firstAssignedAt);
  assert.equal((await get(id + '/retask-requests', C)).length, 4);
  assert.equal((await get(id + '/updates', alt.token)).length, 2);
  assert.ok((await patch(id + '/status', { status: 'COMPLETED' }, alt.token)).completedAt);
  assert.equal((await patch(id + '/reopen', { reason: 'Correction' })).completedAt, null);
  const extra = { requestReason: 'New work', proposedChanges: { whyItMatters: 'Client feedback' } };
  await patch(id + '/status', { status: 'COMPLETED' }, alt.token);
  const completedRequest = '/retask-requests/' + (await submit(201, extra)).id;
  await patch(completedRequest + '/approve', {}, A, 409);
  await patch(completedRequest + '/approve', { reopen: true });
  assert.equal((await get(id)).completedAt, null);
  const pending =
    '/retask-requests/' +
    (await submit(201, { ...extra, proposedChanges: { action: 'Do not apply' } })).id;
  await patch(id + '/status', { status: 'CANCELLED' }, A);
  assert.equal((await get(pending)).status, 'REJECTED');
  assert.equal((await get(id)).flag, null);
  await del(id);
  const replacement = await post('', input);

  const internal = await post('', input, A);
  await get('/' + internal.id, C, 404);
  const ids = [replacement.id, internal.id];
  const assignments = ids.map((actionId) => ({ actionId, ...assignment }));
  await patch(
    '/bulk/assign',
    { assignments: [assignments[0], { ...assignments[1], assignedTo: client.id }] },
    A,
    400,
  );
  assert.equal((await get('/' + replacement.id)).assignedTo, null);
  await patch('/bulk/assign', { assignments });
  assert.equal((await get('?assignedToMe=true&priority=HIGH', E)).length, 2);
  assert.equal((await get('?createdByMe=true', C)).length, 1);
  assert.equal((await get('?limit=1'))[0].id, internal.id);
  await patch('/bulk/status', { ids, status: 'COMPLETED' });
  assert.equal((await get('/summary', E)).completedEstimatedHours, 2.5);
  await del('/bulk/delete', C, 403, { ids });
  await del('/bulk/delete', A, 404, { ids: [replacement.id, crypto.randomUUID()] });
  await get('/' + replacement.id);
  await del('/bulk/delete', A, 200, { ids });
  await http('DELETE', 'projects/' + pid, A, undefined, 409);
  await get('/excel/export', E, 403);
  await post('/excel/import', {}, C, 403);
  const download = (s) => http('GET', path + '/excel/' + s, A, undefined, 200, true);
  const book = new Workbook();
  await book.xlsx.load(await download('template'));
  const sheet = book.worksheets[0];
  assert.equal(sheet.getRow(6).cellCount, 15);
  sheet.getRow(7).values = [
    '',
    'REF-A',
    'Imported',
    '',
    '',
    'Dev',
    1.25,
    assignment.dueDate,
    'High',
    '',
    '',
    '',
    'Initial',
  ];
  sheet.getRow(8).values = ['', '', 'Blank'];
  sheet.getRow(9).values = ['', '', 'Missing hours', '', '', 'Dev'];
  const bytes = await book.xlsx.writeBuffer();
  const upload = (route, n, mode = 'ALL_OR_NOTHING') => {
    const form = new FormData();
    form.append('file', new Blob([bytes]), 'actions.xlsx');
    form.append('importMode', mode);
    return post('/excel/' + route, form, A, n);
  };
  assert.equal((await upload('preview', 200)).validRows, 2);
  await upload('import', 422);
  assert.equal((await get()).length, 0);
  assert.equal((await upload('import', 200, 'VALID_ONLY')).importedRows, 2);
  assert.equal((await upload('preview', 200)).duplicateRows, 2);
  const out = new Workbook();
  await out.xlsx.load(await download('export?isAssigned=true'));
  assert.equal(out.worksheets[0].getCell('M7').value, 'Initial');
  assert.equal((await get('?isAssigned=false')).length, 1);
  const legacyBook = new Workbook();
  const legacySheet = legacyBook.addWorksheet('Old');
  legacySheet.addRow([
    'Flag',
    'Ref',
    'Action',
    'Project / BU',
    'Person',
    'Owner',
    'Due Date',
    'Priority',
    'Status',
    'Why it matters',
    'Date Raised',
    'Notes / Update',
  ]);
  legacySheet.addRow(['', 'L-1', 'Legacy', '', 'Contact', 'Dev', assignment.dueDate, 'HIGH']);
  const legacyUpload = async (route, status) => {
    const form = new FormData();
    form.append('file', new Blob([await legacyBook.xlsx.writeBuffer()]), 'legacy.xlsx');
    return post('/excel/' + route, form, A, status);
  };
  const preview = await legacyUpload('preview', 200);
  assert.equal(preview.templateVersion, 'LEGACY');
  assert.equal(preview.errors[0].code, 'EXCEL_ESTIMATION_REQUIRED');
  legacySheet.getCell('M1').value = 'Estimated Hours';
  legacySheet.getCell('M2').value = 1.25;
  legacySheet.getCell('D2').value = 'Different project';
  await legacyUpload('import', 422);
  legacySheet.getCell('D2').value = '';
  await legacyUpload('import', 200);
  const old = await m.findOneByOrFail('ActionTrackerItem', { projectId: pid, referenceNo: 'L-1' });
  assert.equal(old.person, 'Contact');
  assert.equal(old.ownerId, dev.id);
  const outside = await http('POST', 'projects/' + other + '/action-tracker', A, input, 201);
  const imported = (await get('?isAssigned=true&search=REF-A'))[0];
  assert.equal(imported.source, 'EXCEL');
  await del('/bulk/delete', A, 404, { ids: [imported.id, outside.id] });
  await get('/' + imported.id);
  await patch('/' + imported.id + '/assign', { ...assignment, assignedTo: alt.id });
  await m.delete('UserProject', { projectId: pid, userId: alt.id });
  await patch('/' + imported.id + '/assign', { ...assignment, assignedTo: alt.id }, A, 400);
  await http('PATCH', 'projects/' + pid, A, { name: 'Renamed ' + crypto.randomUUID() });
  assert.equal((await get('/' + imported.id)).referenceNo, 'REF-A');
  if (source.options.type === 'mssql') {
    const race = (url, b, t) =>
      fetch(base + path + url, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify(b),
      }).then((r) => r.status);
    const [x, y] = await Promise.all([post('', input), post('', input)]);
    assert.notEqual(x.referenceNo, y.referenceNo);
    const [edit, assign] = await Promise.all([
      race('/' + x.id, { action: 'Before' }, C),
      race('/' + x.id + '/assign', assignment, A),
    ]);
    assert.ok([200, 403].includes(edit));
    assert.equal(assign, 200);
    await patch('/' + x.id, input, C, 403);
    const decision =
      '/retask-requests/' + (await post('/' + x.id + '/retask-requests', proposal)).id;
    assert.deepEqual(
      (
        await Promise.all([
          race(decision + '/approve', {}, A),
          race(decision + '/reject', { reviewRemarks: 'Rejected' }, A),
        ])
      ).sort(),
      [200, 409],
    );
  }
  await require('./task-category-api')({
    http,
    base,
    m,
    pid,
    other,
    A,
    C,
    E,
    alt,
    assignment,
    get,
    post,
    patch,
    del,
    download,
    native: source.options.type === 'mssql' || !!process.env.V9_PG_PORT,
  });
  await m.delete('UserProject', { projectId: pid, userId: dev.id });
  await get('', E, 403);
};
