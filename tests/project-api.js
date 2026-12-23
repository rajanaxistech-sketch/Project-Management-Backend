const assert = require('node:assert/strict');
module.exports = async function projectApi({
  api,
  admin,
  token,
  role,
  path,
  me,
  source,
  seed,
  ids,
  base,
}) {
  const root = 'projects';
  const companyId = (await source.manager.findOneByOrFail('Project', { id: ids[0] })).companyId;
  const get = async (url, t = admin, status = 200) => (await api('GET', url, status, t)).data;
  const post = (name, status = 201) => api('POST', root, status, admin, { companyId, name });
  const grant = (permissionKeys) =>
    api('PUT', role + '/permissions', 200, admin, { permissionKeys });
  const assign = (projectIds, status = 200) =>
    api('PUT', path + '/projects', status, admin, { projectIds });
  const drop = () => get(root + '/dropdown', token);
  const raw = async (method, url, body) =>
    (
      await fetch(base + url, {
        method,
        headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    ).status;
  await get(root, null, 401);
  await get(root, token, 403);
  await get(root + '/invalid', admin, 400);
  await get(root + '/' + crypto.randomUUID(), admin, 404);
  assert.deepEqual(
    (await drop()).map((x) => x.id),
    [ids[0]],
  );
  await get(root + '/' + ids[1], token, 403);
  await grant(['settings.projects.view']);
  await get(root, token);
  await api('PATCH', root + '/' + ids[0], 200, token, {
    name: (await get(root + '/' + ids[0])).name,
  });
  assert.equal((await get(root + '/' + ids[0])).updatedBy, (await get('auth/me', token)).id);
  await grant([]);
  await get(root, token, 403);
  await api('DELETE', root + '/' + ids[0], 403, token);
  for (const name of [undefined, null, '', '  ', 'a', 'z'.repeat(151), true, 'a\nb'])
    await post(name, 400);
  for (const name of ['Healtheria', ' HEALTHERIA ', 'Cleopia    Fragrances'])
    assert.equal((await post(name, 409)).code, 'PROJECT_ALREADY_EXISTS');
  const prefix = 'P' + crypto.randomUUID();
  const create = () => raw('POST', root, { companyId, name: prefix + ' One' });
  assert.deepEqual((await Promise.all([create(), create()])).sort(), [201, 409]);
  const p = (await post('  ' + prefix + '   Two ')).data;
  assert.equal(p.name, prefix + ' Two');
  assert.ok(p.createdAt && p.isActive);
  assert.equal(p.createdBy, me.id);
  const url = root + '/' + p.id;
  const rename = (name, status = 200) => api('PATCH', url, status, admin, { name });
  const status = (isActive, code = 200) => api('PATCH', url + '/status', code, admin, { isActive });
  const remove = (code = 200) => api('DELETE', url, code, admin);
  for (const q of ['page=0', 'limit=101', 'sortBy=key', 'sortOrder=BAD', 'isActive=1'])
    await get(root + '?' + q, admin, 400);
  const page = await api(
    'GET',
    root + '?isActive=true&sortBy=name&sortOrder=ASC&limit=1&page=2&search=' + prefix.toUpperCase(),
    200,
    admin,
  );
  assert.equal(page.pagination.totalRecords, 2);
  assert.equal(page.pagination.totalPages, 2);
  assert.equal(page.data[0].id, p.id);
  assert.equal((await get(url + '/usage')).isInUse, false);
  await rename(prefix + ' ONE', 409);
  await rename(p.name);
  await rename(p.name.toLowerCase());
  assert.equal((await get(url)).name, p.name.toLowerCase());
  await api('PATCH', url, 400, admin, { name: 'Bad', isActive: false });
  await status('false', 400);
  await status(false);
  await status(false);
  await post(p.name, 409);
  assert.equal((await get(root + '?isActive=false&search=' + prefix))[0].id, p.id);
  assert.ok(!(await get(root + '/dropdown')).some((x) => x.id === p.id));
  await assign([p.id], 400);
  await status(true);
  await assign([p.id]);
  const changed = (await rename(prefix + ' Three')).data;
  assert.equal(changed.id, p.id);
  assert.equal(changed.updatedBy, me.id);
  assert.ok(changed.updatedAt >= p.createdAt);
  assert.deepEqual(
    (await drop()).map(({ name, id }) => ({ name, id })),
    [{ name: changed.name, id: p.id }],
  );
  const usage = await get(url + '/usage');
  assert.deepEqual(usage.dependencies, {
    assignedUsers: 1,
    approvals: 0,
    workLogs: 0,
    taskCategories: 8,
    passwordCategories: 0,
    passwords: 0,
    contentCalendar: 0,
    actionTracker: 0,
    documentFiles: 0,
    documentFolders: 0,
  });
  assert.equal(usage.totalDependencies, 9);
  for (const item of [usage, await get(url), ...(await get(root + '?search=Three'))]) {
    assert.ok(item.isInUse && item.canEdit && !item.canDelete && !item.canChangeStatus);
  }
  assert.equal((await remove(409)).code, 'PROJECT_IN_USE');
  assert.equal((await status(false, 409)).code, 'PROJECT_IN_USE');
  assert.equal((await drop())[0].id, p.id);
  await assign([]);
  assert.deepEqual(await drop(), []);
  assert.equal((await remove(409)).code, 'PROJECT_IN_USE');
  // Remove seeded default categories to test pure empty-project deletion race
  await source.getRepository('TaskCategoryEvent').delete({ projectId: p.id });
  await source.getRepository('TaskCategory').delete({ projectId: p.id });
  const results = await Promise.all([
    raw('DELETE', url),
    raw('PUT', path + '/projects', { projectIds: [p.id] }),
  ]);
  if (results[0] === 409) {
    assert.equal(results[1], 200);
    assert.equal((await drop())[0].id, p.id);
    await assign([]);
    await remove();
  } else {
    assert.deepEqual(results, [200, 400]);
    assert.deepEqual(await drop(), []);
  }
  const deleted = await source
    .getRepository('Project')
    .findOneOrFail({ where: { id: p.id }, withDeleted: true });
  assert.ok(deleted.deletedAt);
  assert.equal(deleted.deletedBy, me.id);
  await get(url, admin, 404);
  await remove(404);
  await status(true, 404);
  await assign([p.id], 400);
  await post(changed.name, 409);
  assert.deepEqual(await get(root + '?search=' + encodeURIComponent(changed.name)), []);
  const seeded = root + '/' + ids[0],
    original = (await get(seeded)).name;
  await api('PATCH', seeded, 200, admin, { name: prefix + ' Seed' });
  await seed();
  assert.equal((await get(seeded)).name, prefix + ' Seed');
  assert.deepEqual(await get(root + '?search=' + encodeURIComponent(original)), []);
  await api('PATCH', seeded, 200, admin, { name: original });
  const other = (await get(root + '?search=' + prefix))[0];
  await source.getRepository('TaskCategoryEvent').delete({ projectId: other.id });
  await source.getRepository('TaskCategory').delete({ projectId: other.id });
  await api('DELETE', root + '/' + other.id, 200, admin);
  await assign([ids[0]]);
};
