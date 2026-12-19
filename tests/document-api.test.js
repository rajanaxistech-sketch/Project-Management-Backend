const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { EventEmitter, once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const JSZip = require('jszip');
require('ts-node/register/transpile-only');
test('Document Library HTTP lifecycle with isolated database and local disk', async (t) => {
  const cwd = process.cwd(),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-test-'));
  const sqlDir = process.env.DOCUMENT_SQL_TEST_DIR;
  const db = sqlDir ? null : new PGlite();
  t.after(async () => {
    process.chdir(cwd);
    await db?.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  });
  process.chdir(temp);
  fs.mkdirSync('env');
  fs.writeFileSync('.env', 'APP_ENV=stage');
  let password = randomUUID();
  fs.writeFileSync(
    'env/.env.stage',
    `INITIAL_COMPANY_NAME=Fixture
DB_HOST=invalid
DB_PORT=5432
DB_NAME=postgres
DB_USERNAME=test
DB_PASSWORD=test
DB_SSL=false
JWT_SECRET=${randomUUID()}
JWT_EXPIRES_IN=1h
PORT=5000
APP_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000
ADMIN_EMAIL=admin@example.com
ADMIN_NAME=Admin
ADMIN_PASSWORD=${password}
SMTP_HOST=invalid
SMTP_PORT=465
SMTP_USER=test
SMTP_PASSWORD=test
EMAIL_FROM=test@example.com`,
  );
  Object.assign(process.env, {
    STORAGE_DRIVER: 'local',
    LOCAL_STORAGE_PATH: path.join(temp, 'data'),
    DOCUMENT_SCANNER_PATH: '',
    DOCUMENT_MAX_VIDEO_SIZE_MB: '1',
    DOCUMENT_MAX_FILE_SIZE_MB: '1',
    DOCUMENT_MAX_UPLOAD_SIZE_MB: '2',
    DOCUMENT_MAX_ZIP_SIZE_MB: '1',
    DOCUMENT_MAX_FILES: '3',
    DOCUMENT_MAX_FOLDER_DEPTH: '5',
    DOCUMENT_BULK_LIMIT: '100',
  });
  if (sqlDir) {
    const profile = fs.readFileSync(path.join(sqlDir, 'env/.env.local'));
    const config = require('dotenv').parse(profile);
    assert.match(config.LOCAL_DB_NAME, /^doc_[a-f0-9]{16}_test$/);
    assert.equal(config.LOCAL_DB_HOST, '127.0.0.1');
    fs.writeFileSync('.env', 'APP_ENV=local');
    fs.writeFileSync('env/.env.local', profile);
    password = config.ADMIN_PASSWORD;
  }
  const { source } = require('../src/database/data-source');
  // Only substitute the connection transport. Execute migrations, transactions and SQL in PGlite.
  const conn = new EventEmitter();
  conn.query = async (sql, params) => {
    const raw = params?.length ? await db.query(sql, params) : (await db.exec(sql)).at(-1);
    return {
      ...raw,
      command: sql.trim().split(/\s/)[0],
      rowCount: raw?.affectedRows ?? raw?.rows.length,
    };
  };
  if (db)
    source.driver.createPool = async () => ({
      connect: (cb) => cb(null, conn, () => {}),
      end: (cb) => cb(),
    });
  await source.initialize();
  t.after(() => source.destroy());
  await source.runMigrations();
  const m = source.manager;
  for (const key of ['role', 'permission', 'admin']) {
    const seed = Object.values(require('../src/database/seeders/' + key + '.seeder'))[0];
    await seed(m);
    if (key === 'permission') assert.equal(await seed(m), 0);
  }
  const admin = await m.findOneByOrFail('User', { email: 'admin@example.com' });
  await require('../src/database/seeders/project.seeder').seedProjects(m, admin.id);
  const [{ id: pid }, { id: other }] = await m.find('Project');
  const server = require('../src/app').app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const base = '/projects/' + pid + '/document-library';
  let token = '';
  async function call(method, url, status = 200, body, binary = false) {
    const headers = { Authorization: 'Bearer ' + token };
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const r = await fetch(root + (url.startsWith('!') ? url.slice(1) : base + url), {
      method,
      headers,
      body,
    });
    if (r.status !== status)
      assert.fail(
        method +
          ' ' +
          url +
          ' expected ' +
          status +
          ' received ' +
          r.status +
          ' ' +
          (await r.text()).slice(0, 500),
      );
    if (binary) return r;
    const json = await r.json();
    assert.equal(json.success, status < 400);
    if (json.success)
      assert.doesNotMatch(JSON.stringify(json), /storageKey|storageProvider|LOCAL_STORAGE_PATH/);
    return json.data;
  }
  const get = (u, s) => call('GET', u, s),
    post = (u, b, s = 201) => call('POST', u, s, b),
    patch = (u, b, s) => call('PATCH', u, s, b),
    del = (u, b, s) => call('DELETE', u, s, b);
  await get('/configuration', 401);
  token = (await post('!/auth/login', { email: admin.email, password }, 200)).token;
  assert.equal((await get('/configuration')).maxFolderDepth, 5);
  const folder = (name, parentFolderId = null, s) => post('/folders', { name, parentFolderId }, s);
  const a = (await folder('Marketing')).id;
  const child = (await folder('Images', a)).id;
  const dest = (await folder('Other')).id;
  await post('/folders', {}, 400);
  await folder('Marketing', null, 409);
  await folder('no parent', randomUUID(), 404);
  await folder('MARKETING', null, 409);
  await folder('..', null, 422);
  assert.equal((await get('/folders')).length, 2);
  const folderUrl = '/folders/' + a,
    sub = '/folders/' + child;
  await patch(folderUrl + '/move', { destinationFolderId: child }, 409);
  await patch(sub + '/move', { destinationFolderId: child }, 409);
  await patch(folderUrl, { name: 'Assets' });
  await patch(folderUrl + '/move', { destinationFolderId: dest });
  assert.equal((await get(sub + '/breadcrumbs')).at(-2).name, 'Assets');
  assert.equal((await get('/folders/tree'))[0].children[0].children[0].id, child);
  const deep = (await folder('Four', child)).id;
  const last = (await folder('Five', deep)).id;
  await folder('Too deep', last, 409);
  const otherBase = '!/projects/' + other + '/document-library';
  await get(otherBase + sub, 404);
  await post(otherBase + '/folders', { name: 'Assets' });
  await folder('Images', dest);
  const otherFolder = (await post(otherBase + '/folders', { name: 'Other project' })).id;
  await patch(sub + '/move', { destinationFolderId: otherFolder }, 404);
  function form(pairs, folderId, replace = false) {
    const body = new FormData();
    if (folderId) body.append('folderId', folderId);
    for (const [name, bytes, mime] of pairs)
      body.append(replace ? 'file' : 'files', new Blob([bytes], { type: mime }), name);
    return body;
  }
  const upload = (pairs, folderId, status) => post('/files/upload', form(pairs, folderId), status);
  const sample = ['résumé.txt', 'hello', 'text/plain'];
  const pdf = ['test.pdf', '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'application/pdf'];
  const svg = ['vector.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml'];
  for (const bad of [
    ['bad.exe', 'MZ'],
    ['bad.pdf', 'MZ'],
    ['bad.json', '{'],
    ['bad.xml', '<!DOCTYPE x><x/>'],
    ['bad.svg', '<x/>'],
    ['bad.jpg', 'text'],
    ['x.txt', 'test', 'image/png'],
  ])
    await upload([sample, bad], child, 415);
  await upload([], child, 400);
  await upload([['large.mp4', Buffer.alloc(1048577), 'video/mp4']], child, 413);
  await upload([['zero.txt', '']], child, 422);
  await upload([['a.txt', 'x'.repeat(1048577)]], child, 413);
  await upload([sample, sample, sample, sample], child, 413);
  await upload(
    ['a', 'b', 'c'].map((n) => [n + '.txt', 'x'.repeat(750000)]),
    child,
    413,
  );
  assert.equal((await get('/summary')).totalFiles, 0);
  const storage = require('../src/services/document-storage.service');
  const config = require('../src/config/env').storage;
  config.DOCUMENT_SCANNER_PATH = path.join(temp, 'missing-scanner');
  await upload([sample], child, 503);
  config.DOCUMENT_SCANNER_PATH = '';
  const realPut = storage.put;
  let attempts = 0;
  const mock = t.mock.method(storage, 'put', async (...args) => {
    if (++attempts === 2)
      throw new (require('../src/utils/api-error').ApiError)(
        503,
        'Test storage unavailable',
        'FILE_STORAGE_UNAVAILABLE',
      );
    return realPut(...args);
  });
  await upload([sample, pdf], child, 503);
  mock.mock.restore();
  assert.equal(await m.count('DocumentCleanup'), 0);
  assert.equal((await get('/summary')).totalFiles, 0);
  const result = await upload([sample, pdf, svg], child);
  assert.equal(result.uploadedCount, 3);
  const first = result.files.find((r) => r.extension === 'txt');
  const fileId = first.id,
    file = '/files/' + fileId;
  const pdfId = result.files.find((r) => r.extension === 'pdf').id;
  const svgId = result.files.find((r) => r.extension === 'svg').id;
  const physical = async (id) =>
    path.join(
      temp,
      'data',
      (await m.findOneOrFail('DocumentFile', { where: { id }, withDeleted: true })).storageKey,
    );
  const original = await physical(fileId);
  assert.match(path.basename(original), /^[0-9a-f-]{36}\.txt$/);
  assert.equal(first.uploadedBy, admin.id);
  assert.equal(first.originalName, sample[0]);
  assert.equal(first.checksum, createHash('sha256').update('hello').digest('hex'));
  assert.equal((await get(file)).folder.id, child);
  await get(otherBase + file, 404);
  await get(otherBase + file + '/preview', 404);
  await upload(
    [
      ['more.txt', 'abc'],
      ['RÉSUMÉ.txt', 'wrong'],
    ],
    child,
    409,
  );
  assert.equal(await m.count('DocumentCleanup'), 0);
  const objects = path.dirname(original);
  assert.equal(fs.readdirSync(objects).length, 3);
  await get('!/' + path.relative(path.join(temp, 'data'), original).replaceAll('\\', '/'), 404);
  assert.equal((await get('/files?folderId=' + child + '&fileType=PDF&extension=pdf')).length, 1);
  assert.equal(
    (await get('/files?uploadedBy=' + admin.id + '&fromDate=2000-01-01&sortBy=fileSize')).length,
    3,
  );
  assert.equal((await get('/search?search=résumé')).files.length, 1);
  assert.equal((await get('?folderId=' + child + '&limit=2')).files.length, 1);
  assert.equal((await get(sub)).fileCount, 3);
  assert.equal(
    (await get(folderUrl)).totalStorageBytes,
    (await get('/summary')).activeStorageBytes,
  );
  assert.equal((await get('/summary')).fileTypes.PDF, 1);
  await patch(file, { storageKey: 'x' }, 400);
  await patch(file, { name: 'other.js' }, 422);
  await patch(file, { name: '東京.txt', description: 'rare phrase' });
  assert.equal((await get('/search?search=rare')).files.length, 1);
  await patch(file + '/move', { destinationFolderId: otherFolder }, 404);
  await patch(file + '/move', { destinationFolderId: null });
  assert.equal(await physical(fileId), original);
  await get('/files/' + svgId + '/preview', 415);
  const binary = (url) => call('GET', url, 200, undefined, true);
  assert.equal(await (await binary('/files/' + pdfId + '/preview')).text(), pdf[1]);
  const preview = await binary(file + '/preview');
  assert.equal(await preview.text(), 'hello');
  assert.match(preview.headers.get('content-disposition'), /^inline/);
  assert.equal(preview.headers.get('x-content-type-options'), 'nosniff');
  const download = await binary(file + '/download');
  assert.match(download.headers.get('content-disposition'), /^attachment;.*filename\*/);
  assert.equal(await download.text(), 'hello');
  const replace = (f, status) => call('PUT', file + '/replace', status, form([f], null, true));
  await replace(pdf, 415);
  assert.equal(fs.readFileSync(original, 'utf8'), 'hello');
  const changed = await replace(['new.txt', 'new bytes']);
  assert.equal(changed.id, fileId);
  assert.notEqual(first.checksum, changed.checksum);
  assert.ok(!fs.existsSync(original));
  const dup = (await upload([['東京.txt', 'dup']], dest)).files[0];
  const zip = await call('POST', '/bulk/download', 200, { fileIds: [fileId, dup.id] }, true);
  const archive = await JSZip.loadAsync(await zip.arrayBuffer());
  assert.equal(Object.keys(archive.files).length, 2);
  assert.deepEqual(
    (await Promise.all(Object.values(archive.files).map((f) => f.async('string')))).sort(),
    ['dup', 'new bytes'],
  );
  const foreign = (await post(otherBase + '/files/upload', form([sample]))).files[0];
  const bulk = { fileIds: [fileId, pdfId] };
  await patch('/bulk/move', { fileIds: [fileId, foreign.id], destinationFolderId: child }, 404);
  await patch('/bulk/move', { ...bulk, destinationFolderId: child });
  await del('/bulk/delete', { fileIds: Array.from({ length: 101 }, () => randomUUID()) }, 400);
  await del('/bulk/delete', bulk);
  await get(file + '/download', 404);
  const restore = (body, s) => patch('/trash/restore', body, s);
  const purge = (body, s) => del('/trash/permanent', body, s);
  await restore(bulk);
  await del(file);
  assert.ok(fs.existsSync(await physical(fileId)));
  const selection = { folderIds: [a] };
  await del(folderUrl);
  await folder('deleted parent', a, 404);
  assert.equal((await get('/trash')).files.length, 1);
  assert.equal((await get('/summary')).trashFiles, 3);
  await restore({ fileIds: [fileId] }, 409);
  await purge(selection, 409);
  await restore(selection);
  await get(file, 404);
  await restore({ fileIds: [fileId], destinationFolderId: dest }, 409);
  await restore({ fileIds: [fileId], destinationFolderId: null });
  await del(folderUrl);
  const usage = '!/projects/' + pid;
  assert.ok((await get(usage + '/usage')).dependencies.documentFolders);
  await del(usage, undefined, 409);
  await purge(selection);
  await get(sub, 404);
  await purge({ fileIds: [fileId] }, 404);
  await del(file);
  const target = await physical(fileId);
  fs.renameSync(target, target + '.bak');
  fs.mkdirSync(target);
  await purge({ fileIds: [fileId] }, 503);
  await restore({ fileIds: [fileId] }, 409);
  fs.rmdirSync(target);
  fs.renameSync(target + '.bak', target);
  await purge({ fileIds: [fileId] });
  assert.ok(!fs.existsSync(target));
  assert.equal(
    (await get('/activity?fileId=' + fileId + '&action=FILE_PERMANENTLY_DELETED')).length,
    1,
  );
  const wav = Buffer.alloc(104);
  wav.write('RIFF');
  wav.writeUInt32LE(96, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(60, 40);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const media = (
    await upload([
      ['sound.wav', wav, 'audio/wav'],
      ['pixel.png', png, 'image/png'],
    ])
  ).files;
  for (const row of media) {
    const url = '/files/' + row.id + '/preview';
    const full = await binary(url);
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), row.extension === 'wav' ? wav : png);
    if (row.extension === 'wav') {
      for (const [Range, status] of [
        ['bytes=10-19', 206],
        ['bytes=105-', 416],
      ]) {
        const response = await fetch(root + base + url, {
          headers: { Authorization: 'Bearer ' + token, Range },
        });
        assert.equal(response.status, status);
        if (status === 206) {
          assert.equal(response.headers.get('content-range'), 'bytes 10-19/104');
          assert.deepEqual(Buffer.from(await response.arrayBuffer()), wav.subarray(10, 20));
        }
      }
    }
  }
  const large = (await upload([['large.txt', 'A'.repeat(1048576)]])).files[0];
  await post('/bulk/download', { fileIds: [large.id, dup.id] }, 413);
  const aborted = await call('POST', '/bulk/download', 200, { fileIds: [large.id] }, true);
  await aborted.body.cancel();
  assert.ok((await get('/summary')).activeStorageBytes > 0);
  await patch(usage, { name: 'Renamed project' });
  await get('/files/' + dup.id);
  const types = require('../src/constants/document-types').formats;
  const docx = new JSZip();
  docx.file('word/document.xml', '<document/>');
  docx.file(
    '[Content_Types].xml',
    '<Types><Override PartName="/word/document.xml" ContentType="' +
      types.get('docx').mimeType +
      '.main+xml"/></Types>',
  );
  const excel = new (require('exceljs').Workbook)();
  excel.addWorksheet('Sheet').addRow(['test']);
  const deck = new JSZip();
  deck.file('ppt/presentation.xml', '<presentation/>');
  deck.file(
    '[Content_Types].xml',
    '<Types><Override PartName="/ppt/presentation.xml" ContentType="' +
      types.get('pptx').mimeType +
      '.main+xml"/></Types>',
  );
  const pack = (zip) => zip.generateAsync({ type: 'nodebuffer' });
  const webp = Buffer.from(
    'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
    'base64',
  ).subarray(0, 42);
  const jpg = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z',
    'base64',
  );
  const mp4 = Buffer.from(
    '000000186674797069736f6d0000020069736f6d6d703432000000086d6f6f76000000086d646174',
    'hex',
  );
  const samples = {
    jpg,
    webp,
    mp4,
    csv: 'a,b\n1,2',
    ai: pdf[1],
    zip: await pack(docx),
    docx: await pack(docx),
    xlsx: await excel.xlsx.writeBuffer(),
    pptx: await pack(deck),
  };
  for (const [ext, bytes] of Object.entries(samples)) {
    const row = (await upload([['sample.' + ext, bytes, types.get(ext).mimeType]])).files[0];
    assert.equal(row.fileType, types.get(ext).fileType);
    if (row.canPreview)
      assert.deepEqual(
        Buffer.from(await (await binary('/files/' + row.id + '/preview')).arrayBuffer()),
        bytes,
      );
    else await get('/files/' + row.id + '/preview', 415);
  }
  const role = await m.findOneByOrFail('Role', { name: 'MEMBER' });
  const userId = randomUUID();
  await m.insert('User', {
    id: userId,
    firstName: 'Test',
    name: 'Test',
    email: 'test@example.org',
    password: 'unused',
    role,
  });
  token = require('../src/utils/jwt').sign({ sub: userId, version: 0 });
  await get('/summary', 403);
  const permissionId = (await m.findOneByOrFail('Permission', { key: 'project.documents.view' }))
    .id;
  await m.insert('RolePermission', { roleId: role.id, permissionId });
  await get('/summary', 403);
  await m.insert('UserProject', { userId, projectId: pid });
  await get('/summary');
  await get('/files/' + dup.id + '/download', 403);
  await purge({ fileIds: [dup.id] }, 403);
  await m.delete('UserProject', { userId, projectId: pid });
  await get('/summary', 403);
});
