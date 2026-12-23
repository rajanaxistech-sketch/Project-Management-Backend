const assert = require('node:assert/strict');
const { Workbook } = require('exceljs');
module.exports = async function categories({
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
  native,
}) {
  const path = 'projects/' + pid + '/task-categories';
  const api = (method, s = '', body, status = 200, t = A) =>
    http(method, path + s, t, body, status);
  const create = (name, status = 201, t = A) => api('POST', '', { name }, status, t);
  const read = (s = '', t = A, status = 200) => api('GET', s, undefined, status, t);
  const status = (id, isActive) => api('PATCH', '/' + id + '/status', { isActive });
  const remove = (id, n = 200) => api('DELETE', '/' + id, undefined, n);
  const defaultNames = [
    'Graphic Designing',
    'Meta Advertising',
    'SEO',
    'Social Media Marketing',
    'Video Editing',
    'Website Content Writing',
    'Website Development',
    'Website Maintenance',
  ];
  assert.deepEqual(
    (await read()).map((c) => c.name),
    defaultNames,
  );
  const companyId = (await m.findOneByOrFail('Project', { id: pid })).companyId;
  const isolated = await http(
    'POST',
    'projects',
    A,
    { companyId, name: 'Category only ' + crypto.randomUUID() },
    201,
  );
  await http('POST', 'projects/' + isolated.id + '/task-categories', A, { name: 'One' }, 201);
  await http('DELETE', 'projects/' + isolated.id, A, undefined, 409);
  await read('', null, 401);
  for (const name of [null, undefined, 1, {}, false, '', '  ', 'a\u0000b', 'x'.repeat(101)])
    await create(name, 400);
  const x = await create('   Graphic   Design  '),
    y = await create('日本語 & Co. / QA');
  assert.equal(x.name, 'Graphic Design');
  assert.ok(x.isActive && x.createdBy && x.createdAt && x.updatedAt);
  for (const name of ['graphic design', 'GRAPHIC  DESIGN', x.name])
    assert.equal((await create(name, 409)).code, 'TASK_CATEGORY_ALREADY_EXISTS');
  await assert.rejects(
    m.insert('TaskCategory', {
      projectId: pid,
      name: 'graphic design',
      normalizedName: 'graphic design',
    }),
    /unique|duplicate/i,
  );
  const outside = 'projects/' + other + '/task-categories';
  const foreign = await http('POST', outside, A, { name: x.name }, 201);
  await http('GET', outside, C, undefined, 403);
  await read('/' + foreign.id, A, 404);
  await read('/bad', A, 400);
  await read('/' + crypto.randomUUID(), A, 404);
  const max = await create('x'.repeat(100));
  await remove(max.id);
  await remove(max.id, 404);
  await read('/' + max.id, A, 404);
  await remove((await create(max.name)).id);
  for (const token of [E, C]) {
    await read('', token, 403);
    await create('Denied', 403, token);
    const graphicMatches = await read('/dropdown?search=graphic', token);
    assert.deepEqual(
      graphicMatches.map((c) => c.name),
      ['Graphic Design', 'Graphic Designing'],
    );
    assert.ok(graphicMatches.some((c) => c.id === x.id));
  }
  const page = await (
    await fetch(base + path + '?page=10&limit=1&sortBy=createdAt&sortOrder=ASC', {
      headers: { Authorization: 'Bearer ' + A },
    })
  ).json();
  assert.deepEqual(page.pagination, { page: 10, limit: 1, total: 10, totalPages: 10 });
  assert.equal(page.data[0].id, y.id);
  assert.equal((await read('?search=GRAPHIC')).length, 2);
  await read('?sortBy=deletedBy', A, 400);
  const one = '/' + x.id;
  for (const body of [
    { name: y.name },
    { name: '' },
    { name: 'x', projectId: other },
    { name: 'x', createdBy: x.id },
  ])
    await api('PATCH', one, body, body.name === y.name ? 409 : 400);
  await api('PATCH', one + '/status', { isActive: 'false' }, 400);
  const renamed = await api('PATCH', one, { name: 'GRAPHIC Design' });
  assert.equal(renamed.id, x.id);
  assert.equal(renamed.updatedBy, x.createdBy);
  const category = (taskCategoryId) => ({ taskCategoryId });
  const input = { action: 'Category test' };
  for (const [id, n] of [
    ['', 400],
    [foreign.id, 404],
    [max.id, 404],
  ])
    await post('', { ...input, ...category(id) }, C, n);
  const a = await post('', { ...input, ...category(x.id) }),
    url = '/' + a.id;
  assert.deepEqual(a.taskCategory, { id: x.id, name: renamed.name, isActive: true });
  await assert.rejects(
    m.update('ActionTrackerItem', a.id, category(foreign.id)),
    /foreign key|constraint/i,
  );
  await assert.rejects(m.delete('TaskCategory', x.id), /foreign key|constraint/i);
  await api('PATCH', one, { name: 'Visual Art' });
  assert.equal((await get(url)).taskCategory.name, 'Visual Art');
  assert.equal((await get('?taskCategoryId=' + x.id))[0].taskCategory.name, 'Visual Art');
  assert.equal(
    (await m.findOneByOrFail('TaskCategoryEvent', { categoryId: x.id, newName: 'Visual Art' }))
      .oldName,
    renamed.name,
  );
  const counts = await read(one + '/usage');
  assert.equal(counts.actionCount, 1);
  assert.equal(counts.canDelete, false);
  await status(x.id, false);
  await status(x.id, false);
  assert.equal(
    await m.countBy('TaskCategoryEvent', {
      categoryId: x.id,
      eventType: 'TASK_CATEGORY_DEACTIVATED',
    }),
    1,
  );
  assert.equal((await read('?isActive=false'))[0].id, x.id);
  assert.equal((await read('?isActive=true')).length, 9);
  assert.equal((await read('/dropdown')).length, 9);
  await post('', { ...input, ...category(x.id) }, C, 409);
  assert.equal(
    (await patch(url, { action: 'Unrelated', ...category(x.id) }, C)).taskCategory.isActive,
    false,
  );
  assert.equal((await patch(url, category(null), C)).taskCategory, null);
  await status(x.id, true);
  await patch(url, category(x.id), C);
  await patch(
    url + '/assign',
    { ...assignment, estimatedHours: undefined, ...category(x.id) },
    A,
    400,
  );
  await patch(url + '/assign', assignment);
  await patch(url, category(null), C, 403);
  await patch(url, category(null), E, 403);
  await patch(
    '/bulk/assign',
    { assignments: [{ actionId: a.id, ...assignment, ...category(null) }] },
    C,
    403,
  );
  const propose = async (id) =>
    '/retask-requests/' +
    (
      await post(url + '/retask-requests', {
        requestReason: 'Change',
        proposedChanges: category(id),
      })
    ).id;
  const request = await propose(y.id);
  assert.equal((await read('/' + y.id + '/usage')).pendingRequestCount, 1);
  await remove(y.id, 409);
  const detail = await get(request, C);
  assert.equal(detail.currentTaskCategory.id, x.id);
  assert.equal(detail.proposedTaskCategory.id, y.id);
  await status(y.id, false);
  await patch(request + '/approve', {}, A, 409);
  assert.equal((await get(request)).status, 'PENDING');
  assert.equal((await get(url)).taskCategoryId, x.id);
  await status(y.id, true);
  await patch(request + '/approve', {});
  assert.equal((await get(url)).taskCategoryId, y.id);
  await patch((await propose(null)) + '/withdraw', {}, C);
  await patch((await propose(null)) + '/reject', { reviewRemarks: 'Keep' });
  assert.equal((await get(url)).taskCategoryId, y.id);
  await patch((await propose(null)) + '/approve', {});
  assert.equal((await get(url)).taskCategory, null);
  await patch((await propose(x.id)) + '/approve', {});
  assert.ok(
    (await get(url + '/history?limit=100')).some(
      (e) =>
        e.eventType === 'ACTION_CATEGORY_CHANGED' && e.oldValues.taskCategory.name === 'Visual Art',
    ),
  );
  const b = await post('', { ...input, ...category(null) }, A);
  assert.equal(b.taskCategory, null);
  assert.ok((await get('?uncategorized=true')).some((row) => row.id === b.id));
  await get('?taskCategoryId=' + x.id + '&uncategorized=true', A, 400);
  await post('/' + b.id + '/updates', { notes: 'Uncategorized' }, A);
  const ids = [a.id, b.id];
  const bulk = (id) =>
    patch('/bulk/assign', {
      assignments: ids.map((actionId) => ({ actionId, ...assignment, ...category(id) })),
    });
  await bulk(y.id);
  await bulk(null);
  assert.equal((await get(url)).taskCategory, null);
  await bulk(x.id);
  await status(x.id, false);
  await patch(url + '/status', { status: 'IN_PROGRESS' }, E);
  await post(url + '/updates', { notes: 'Progress' }, E);
  await patch('/bulk/status', { ids, status: 'COMPLETED' });
  const filter = '?taskCategoryId=' + x.id + '&priority=HIGH&status=COMPLETED&dueFrom=2099-01-01';
  assert.equal((await get(filter + '&limit=1')).length, 1);
  for (const [token, n] of [
    [A, 2],
    [C, 1],
    [E, 2],
  ]) {
    const summary = await get('/summary' + filter, token);
    assert.equal(summary.totalActions, n);
    assert.deepEqual(summary.categorySummary, [
      {
        taskCategoryId: x.id,
        categoryName: 'Visual Art',
        totalActions: n,
        completedActions: n,
        pendingActions: 0,
        overdueActions: 0,
      },
    ]);
  }
  const dashboard = await http(
    'GET',
    'dashboard/action-tracker?projectId=' + pid + '&taskCategoryId=' + x.id,
    A,
  );
  assert.equal(dashboard.actions.totalActions, 2);
  assert.equal((await get('/work-summary?taskCategoryId=' + x.id)).completedActions, 2);
  assert.ok(
    (await get('/summary?uncategorized=true')).categorySummary.some(
      (g) => g.taskCategoryId === null && g.totalActions > 0,
    ),
  );
  const exported = new Workbook();
  await exported.xlsx.load(await download('export' + filter));
  assert.equal(exported.worksheets[0].getCell('D7').value, 'Visual Art');
  assert.equal(exported.worksheets[0].rowCount, 8);
  await del(url);
  await del('/' + b.id);
  assert.equal((await remove(x.id, 409)).code, 'TASK_CATEGORY_IN_USE');
  const book = new Workbook();
  await book.xlsx.load(await download('template'));
  const sheet = book.worksheets[0];
  assert.equal(sheet.getCell('D6').value, 'Task Category');
  assert.deepEqual(sheet.getCell('D7').dataValidation.formulae, ['TaskCategories']);
  const upload = async (mode = 'preview', n = 200) => {
    const form = new FormData();
    form.append('file', new Blob([await book.xlsx.writeBuffer()]), 'tasks.xlsx');
    return post('/excel/' + mode, form, A, n);
  };
  sheet.getRow(7).values = ['', '', 'Workbook test', ' 日本語  & co. / QA '];
  sheet.getRow(8).values = ['', '', 'Blank category', ''];
  assert.equal((await upload()).preview[0].taskCategoryId, y.id);
  assert.equal((await get('?search=Workbook')).length, 0);
  await status(y.id, false);
  await upload('import', 422);
  await status(y.id, true);
  await api('PATCH', '/' + y.id, { name: 'New Name' });
  await upload('import', 422);
  for (const value of ['Unknown', 'Visual Art', 'Graphic Design']) {
    sheet.getCell('D7').value = value;
    const error = (await upload()).errors[0];
    assert.equal(error.rowNumber, 7);
    assert.equal(error.column, 'Task Category');
  }
  sheet.getCell('D7').value = 'new   NAME';
  assert.equal((await upload('import')).importedRows, 2);
  assert.equal((await get('?search=Workbook'))[0].taskCategoryId, y.id);
  assert.equal((await get('?search=Blank%20category'))[0].taskCategory, null);
  assert.equal((await read()).length, 10);
  const user = await m.findOneOrFail('User', { where: { id: alt.id }, relations: { role: true } });
  await m.insert('UserProject', { userId: alt.id, projectId: pid });
  const grant = async (action) => {
    const p = await m.findOneByOrFail('Permission', { key: 'project.task_category.' + action });
    const pair = { roleId: user.role.id, permissionId: p.id };
    await m.insert('RolePermission', { ...pair });
    return pair;
  };
  await grant('view');
  const pair = await grant('create');
  assert.equal(
    await require(
      process.env.PMS_TEST_DIR
        ? '../dist/database/seeders/permission.seeder'
        : '../src/database/seeders/permission.seeder',
    ).seedPermissions(m),
    0,
  );
  const custom = await create('Custom', 201, alt.token);
  assert.equal((await read(one + '/usage', alt.token)).actionCount, undefined);
  assert.equal((await read('/' + custom.id, alt.token)).canDelete, false);
  assert.equal((await m.delete('RolePermission', pair)).affected, 1);
  await create('Revoked', 403, alt.token);
  await m.update('User', alt.id, { isActive: false });
  await read('', alt.token, 401);
  if (native) {
    const race = async (method, s, body) =>
      (
        await fetch(base + s, {
          method,
          headers: { Authorization: 'Bearer ' + A, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).status;
    assert.deepEqual(
      (await Promise.all(['Race', 'RACE'].map((name) => race('POST', path, { name })))).sort(),
      [201, 409],
    );
    const [deleted, assigned] = await Promise.all([
      race('DELETE', path + '/' + custom.id),
      race('POST', 'projects/' + pid + '/action-tracker', { ...input, ...category(custom.id) }),
    ]);
    assert.ok((deleted === 200 && assigned === 404) || (deleted === 409 && assigned === 201));
  }
};
