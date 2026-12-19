const assert = require('node:assert/strict');
module.exports = async function passwordApi({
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
  currentPassword,
  user,
  logs,
  sent,
}) {
  const companyId = (await source.manager.findOneByOrFail('Project', { id: ids[0] })).companyId;
  const cats = 'projects/' + ids[0] + '/password-categories',
    otherCats = 'projects/' + ids[1] + '/password-categories',
    link = 'https://accounts.google.com/',
    root = 'projects/' + ids[0],
    url = root + '/passwords',
    other = 'projects/' + ids[1] + '/passwords';
  const get = async (route, status = 200, t = admin) => (await api('GET', route, status, t)).data;
  const post = async (route, body, status = 201, t = admin) =>
    (await api('POST', route, status, t, body)).data;
  const patch = async (route, body, status = 200) =>
    (await api('PATCH', route, status, admin, body)).data;
  const del = (route, status = 200, body) => api('DELETE', route, status, admin, body);
  const grant = (permissionKeys) =>
    api('PUT', role + '/permissions', 200, admin, { permissionKeys });
  const raw = async (method, route, body, t = admin) =>
    fetch(base + route, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(t ? { Authorization: 'Bearer ' + t } : {}),
      },
      body: JSON.stringify(body),
    });
  const repo = source.getRepository('ProjectPassword');
  assert.equal(await repo.count({ withDeleted: true }), 0);
  await get('password-categories', 404);
  await get(cats, 401, null);
  assert.deepEqual(await get(cats + '/dropdown'), []);
  const seeded = [];
  for (const name of ['Cprocket', 'Gmail', 'SOP']) seeded.push(await post(cats, { name, link }));
  const foreign = await post(otherCats, { name: 'Gmail', link });
  assert.notEqual(foreign.id, seeded[1].id);
  await patch(cats + '/' + seeded[1].id, { link: 'https://example.org/login' });
  assert.equal((await get(otherCats + '/' + foreign.id)).link, link);
  const outside = cats + '/' + foreign.id;
  await get(outside, 404);
  await get(outside + '/usage', 404);
  await del(outside, 404);
  await patch(outside, { name: 'Wrong' }, 404);
  await patch(outside + '/status', { isActive: false }, 404);
  await post(cats, { name: 'Gmail', link, projectId: ids[1] }, 400);
  await post(cats, { name: 'Gmail' }, 400);
  assert.equal((await get(root + '/usage')).dependencies.passwordCategories, 3);

  assert.deepEqual(
    seeded.map((x) => x.name),
    ['Cprocket', 'Gmail', 'SOP'],
  );
  await patch(cats + '/' + seeded[1].id, { name: 'G Suite' });
  await del(cats + '/' + seeded[2].id);
  await seed();
  assert.deepEqual(
    (await get(cats + '/dropdown')).map((x) => x.name),
    ['Cprocket', 'G Suite'],
  );
  const candidate = { link, name: '  Test    Category  ' };
  const replies = await Promise.all([raw('POST', cats, candidate), raw('POST', cats, candidate)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409]);
  const cat = (await replies.find((r) => r.status === 201).json()).data;
  assert.equal(cat.name, 'Test Category');
  assert.equal(cat.createdBy, me.id);
  assert.equal(cat.isActive, true);
  const categoryId = cat.id,
    category = cats + '/' + categoryId;
  await post(cats, { link, name: 'test CATEGORY' }, 409);
  await patch(category, { name: 'G Suite' }, 409);
  await patch(category, { name: 'TEST CATEGORY' });
  await patch(category + '/status', { isActive: false });
  assert.equal((await get(cats + '?isActive=false&search=test'))[0].id, categoryId);
  assert.equal((await get(cats + '?search=unmatched')).length, 0);
  assert.equal((await get(cats + '?sortBy=name&sortOrder=ASC&limit=1'))[0].name, 'Cprocket');
  const password = '  🔐 ' + crypto.randomUUID() + '  ',
    body = {
      username: 'Case.Name',
      password,
      categoryId,
      accessGivenTo: [{ userId: me.id }, { userId: user.id }],
    };
  await post(url, { ...body, link }, 400);
  await post(url, body, 409);
  await patch(category + '/status', { isActive: true });
  await post(url, { ...body, accessGivenTo: [{ userId: me.id }, { userId: me.id }] }, 400);
  await post(url, { ...body, forwardedTo: [{ externalName: 'Agency', userId: me.id }] }, 400);
  await post(url, { ...body, categoryId: seeded[2].id }, 404);
  await post('projects/' + crypto.randomUUID() + '/passwords', body, 404);
  const only = 'projects/' + (await post('projects', { companyId, name: 'Category only' })).id;
  await post(only + '/password-categories', { name: 'Example', link });
  assert.equal((await get(only + '/usage')).dependencies.passwordCategories, 1);
  await del(only, 409);
  await patch(only + '/status', { isActive: false }, 409);
  await patch(only, { name: 'Renamed with category' });
  const spare = (await post('projects', { companyId, name: 'Unused for credentials' })).id;
  const unused = 'projects/' + spare;
  await patch(unused + '/status', { isActive: false });
  await post(unused + '/passwords', body, 409);
  await del(unused);
  await post(unused + '/passwords', body, 404);
  const invalid = await raw('POST', url, { ...body, username: null });
  assert.equal(invalid.status, 400);
  assert.ok(!(await invalid.text()).includes(password));
  const { id } = await post(url, body);
  const item = url + '/' + id;
  const encrypted = () =>
    repo
      .createQueryBuilder('p')
      .addSelect(['p.encryptedPassword', 'p.passwordIv', 'p.passwordAuthTag', 'p.keyVersion'])
      .where({ id })
      .getOneOrFail();
  const first = await encrypted();
  assert.ok(first.encryptedPassword && first.encryptedPassword !== password);
  assert.equal((await repo.findOneBy({ id })).encryptedPassword, undefined);
  await post(url, body, 409);
  await post(other, {
    ...body,
    categoryId: (await post(otherCats, { link, name: 'Same username' })).id,
    accessGivenTo: [],
  });
  await del(category, 409);
  await patch(category + '/status', { isActive: false }, 409);
  await patch(category, { name: 'Updated Category', link: 'https://example.com/login?lang=en' });
  assert.equal((await get(item)).category.link, 'https://example.com/login?lang=en');
  assert.equal((await get(url))[0].category.link, 'https://example.com/login?lang=en');
  assert.equal(
    (await get(cats + '?isInUse=true&requiresLinkSetup=false&search=example.com'))[0].id,
    cat.id,
  );
  assert.equal(
    (await get(root + '/password-audit-logs')).find(
      (x) => x.categoryId === cat.id && x.action === 'CATEGORY_LINK_CHANGED',
    ).previousHostname,
    'accounts.google.com',
  );
  assert.equal((await get(item)).category.name, 'Updated Category');
  assert.equal((await encrypted()).encryptedPassword, first.encryptedPassword);
  await post(other, { ...body, accessGivenTo: [] }, 404);
  await patch(item, { categoryId: foreign.id }, 404);
  assert.equal((await get(category + '/usage')).totalDependencies, 1);
  await del(category, 409);
  const listed = (await get(cats + '?search=Updated'))[0];
  assert.ok(listed.isInUse && !listed.canDelete && !listed.canChangeStatus && listed.canEdit);
  await grant(['settings.password_categories.view']);
  assert.equal((await get(category + '/usage', 200, token)).totalDependencies, undefined);
  await get(url, 403, token);
  await grant(['project.passwords.view']);
  await get(cats, 403, token);
  await api('PATCH', category, 403, token, { link });
  await get(cats + '/dropdown', 200, token);
  await get(root + '/password-audit-logs', 403, token);
  await get(other, 403, token);
  await get(item, 200, token);
  await post(item + '/reveal/request-otp', {}, 403, token);
  await grant(['project.passwords.view', 'project.passwords.reveal']);
  await post(other + '/' + id + '/reveal/request-otp', {}, 403, token);
  await api('PUT', path + '/projects', 200, admin, { projectIds: [] });
  await get(cats + '/dropdown', 403, token);
  await get(item, 403, token);
  await patch(item, { accessGivenTo: [{ userId: user.id }] }, 400);
  await api('PUT', path + '/projects', 200, admin, { projectIds: [ids[0]] });
  await grant([]);
  await get(item, 403, token);
  assert.ok(
    (await get(root + '/users/dropdown')).some(
      (u) => u.id === user.id && Object.keys(u).length === 2,
    ),
  );
  await get(other + '/' + id, 404);
  await get(url + '?sortBy=password', 400);
  const d = await get(item);
  assert.equal(d.accessGivenTo.length, 1);
  assert.equal(d.forwardedTo, undefined);
  assert.equal(d.passwordMasked, '********');
  assert.ok(!JSON.stringify(d).includes(password) && !('passwordIv' in d));
  for (const filter of [
    'search=Case',
    'search=updated',
    'categoryId=' + categoryId,
    'twoFactorStatus=UNKNOWN',
    'sortBy=username&limit=1',
  ])
    assert.equal((await get(url + '?' + filter))[0].id, id);
  await patch(
    item,
    { username: 'Rollback', accessGivenTo: [{ userId: crypto.randomUUID() }] },
    400,
  );
  assert.equal((await get(item)).username, body.username);
  const target = seeded[0].id;
  await patch(item, {
    categoryId: target,
    username: 'Changed',
    comments: 'Test',
    accessAs: 'Owner',
    twoFactorStatus: 'ENABLED',
    accessGivenTo: [],
  });
  assert.equal((await get(category + '/usage')).totalDependencies, 0);
  assert.equal((await get(item)).accessGivenTo.length, 0);
  assert.equal((await get(url + '?accessAs=Owner&twoFactorStatus=ENABLED'))[0].username, 'Changed');
  assert.equal((await encrypted()).encryptedPassword, first.encryptedPassword);
  const auth = { currentPassword },
    reveal = item + '/reveal';
  await post(reveal, auth, 404);
  await patch(item, { accessGivenTo: [{ userId: me.id }] });
  const verify = async () => {
    const { challengeId } = await post(reveal + '/request-otp', {}, 200);
    return raw('POST', reveal + '/verify-otp', {
      challengeId,
      otp: sent.at(-1).text.match(/\b[0-9]{6}\b/)[0],
    });
  };
  await patch(item + '/password', { newPassword: 'dummy' }, 403);
  await del(item, 403, {});
  const check = async (expected) => {
    const r = await verify();
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('pragma'), 'no-cache');
    assert.ok((await r.json()).data.password === expected);
  };
  await check(password);

  await patch(item, { comments: 'Only this changes' });
  assert.equal((await get(item)).accessAs, 'Owner');
  assert.equal((await get(item)).forwardedTo, undefined);
  const replacement = crypto.randomUUID();
  await patch(item + '/password', { ...auth, newPassword: replacement });
  await check(replacement);
  const second = await encrypted();
  assert.notEqual(second.passwordIv, first.passwordIv);
  assert.ok(second.passwordUpdatedAt > first.passwordUpdatedAt);
  assert.equal(second.categoryId, target);
  await repo.update(id, { passwordAuthTag: 'AAAAAAAAAAAAAAAAAAAAAA==' });
  assert.equal((await verify()).status, 503);
  await get(item);
  await repo.update(id, { passwordAuthTag: second.passwordAuthTag });
  await source.query(
    "ALTER TABLE password_audit_logs ADD CONSTRAINT test_audit_failure CHECK (action <> 'PASSWORD_ACTIVATED')",
  );
  try {
    await patch(item + '/status', { isActive: false });
    await patch(item + '/status', { isActive: true }, 500);
    assert.equal((await get(item)).isActive, false);
    await post(reveal + '/request-otp', {}, 409);
    await del(cats + '/' + target, 409);
  } finally {
    await source.query('ALTER TABLE password_audit_logs DROP CONSTRAINT test_audit_failure');
  }
  await patch(item + '/status', { isActive: true });
  await source.query(
    "ALTER TABLE password_audit_logs WITH NOCHECK ADD CONSTRAINT test_reveal_failure CHECK (action <> 'PASSWORD_REVEALED')",
  );
  try {
    assert.equal((await verify()).status, 500);
  } finally {
    await source.query('ALTER TABLE password_audit_logs DROP CONSTRAINT test_reveal_failure');
  }
  await del(item, 200, auth);
  await del(item, 404, auth);
  await get(item, 404);
  await patch(item + '/status', { isActive: true }, 404);
  await post(reveal, auth, 404);
  assert.equal((await get(url)).length, 0);
  assert.equal((await repo.findOne({ where: { id }, withDeleted: true })).deletedBy, me.id);
  await del(cats + '/' + target, 409);
  assert.equal((await get(root + '/usage')).dependencies.passwords, 1);
  await api('PUT', path + '/projects', 200, admin, { projectIds: [] });
  assert.equal((await get(root + '/usage')).dependencies.assignedUsers, 0);
  await del(root, 409);
  await patch(root + '/status', { isActive: false }, 409);
  await api('PUT', path + '/projects', 200, admin, { projectIds: [ids[0]] });
  const events = await get(item + '/history?limit=100');
  for (const action of [
    'PASSWORD_CREATED',
    'PASSWORD_REVEALED',
    'PASSWORD_CHANGED',
    'PASSWORD_DELETED',
    'PASSWORD_CATEGORY_CHANGED',
    'PASSWORD_RECIPIENTS_UPDATED',
  ])
    assert.ok(events.some((x) => x.action === action));
  assert.equal(events.filter((x) => x.action === 'PASSWORD_REVEALED').length, 2);
  assert.ok(!JSON.stringify(events).includes(replacement));
  assert.equal((await get(item + '/history?limit=1')).length, 1);
  assert.equal(
    (
      await get(
        root +
          '/password-audit-logs?action=PASSWORD_CHANGED&passwordId=' +
          id +
          '&performedBy=' +
          me.id,
      )
    ).length,
    1,
  );

  const denials = await source
    .getRepository('PasswordAudit')
    .findBy({ action: 'PASSWORD_REVEAL_DENIED' });
  assert.ok(denials.length > 0 && denials.every((e) => !e.projectId && !e.passwordId));
  await patch(category + '/status', { isActive: 'false' }, 400);
  await del(category);
  await del(cats + '/' + seeded[2].id, 404);
  await post(cats, { link, name: 'SOP' }, 409);

  await api('DELETE', item, 403, token, auth);
  assert.ok(
    !JSON.stringify(logs).includes(password) && !JSON.stringify(logs).includes(replacement),
  );
  const race = (await post(cats, { link, name: 'Race' })).id;
  const results = await Promise.all([
    raw('DELETE', cats + '/' + race),
    raw('POST', url, { ...body, categoryId: race }),
  ]);
  assert.ok(
    [
      [200, 404],
      [409, 201],
    ].some((pair) => pair.every((s, i) => results[i].status === s)),
  );
};
