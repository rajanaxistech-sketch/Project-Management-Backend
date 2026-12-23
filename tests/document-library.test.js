const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const JSZip = require('jszip');
require('ts-node/register/transpile-only');
const { formats } = require('../src/constants/document-types');
const { cleanName, inspect, ruleFor } = require('../src/utils/document-validation');
const { mediaRange, zipNames } = require('../src/services/document-download.service');
const { checkMove } = require('../src/services/document-library.service');
const store = require('../src/services/document-storage.service');
const router = require('../src/routes/document-library.routes').default;

test('all 28 routes have matching Postman and cURL examples', () => {
  const urls = router.stack
    .filter((layer) => layer.route)
    .map(({ route }) => Object.keys(route.methods)[0].toUpperCase() + ' ' + route.path);
  assert.equal(new Set(urls).size, 28);
  const group = require('../postman/collection.json')
    .item.find((i) => i.name === 'Project Management')
    .item.find((i) => i.name === 'Document Library');
  const requests = group.item.flatMap((g) => g.item);
  assert.equal(requests.length, 42);
  const doc = fs.readFileSync('docs/document-library-curl.md', 'utf8');
  const curl = [...doc.matchAll(/curl --request (\w+) "\$LIBRARY_URL([^"?]*)/g)].map(
    ([, method, url]) => method + ' ' + (url.replace(/\$(FILE|FOLDER)_ID/g, ':id') || '/'),
  );
  const postman = requests.map(({ request: r, response, event }) => {
    assert.ok(r.header.some((h) => h.key === 'Authorization'));
    assert.ok(response.length >= 2 && event[0].script.exec.length);
    assert.ok(
      doc.includes(r.description.split('\n').find((line) => line.startsWith('curl --request '))),
    );
    return (
      r.method +
      ' ' +
      (r.url
        .split('?')[0]
        .split('/document-library')[1]
        .replace(/{{(file|folder)Id}}/g, ':id') || '/')
    );
  });
  for (const paths of [postman, curl]) assert.deepEqual([...new Set(paths)].sort(), urls.sort());
});
for (const raw of [
  '../a.txt',
  'C:\\dir\\a.txt',
  '/absolute',
  '..',
  'a\u0000.txt',
  'aux.txt',
  'a\u202etxt',
  'a'.repeat(256),
  ' ',
]) {
  test('reject unsafe filename ' + JSON.stringify(raw.slice(0, 15)), () => {
    assert.throws(() => cleanName(raw), { code: 'INVALID_FILE_NAME' });
    assert.throws(() => zipNames([raw]));
  });
}
test('resolve case-insensitive archive collisions and suffix ranges', () => {
  assert.deepEqual(zipNames(['x.pdf', 'X.pdf', 'x (2).pdf']), [
    'x.pdf',
    'X (2).pdf',
    'x (2) (2).pdf',
  ]);
  assert.deepEqual(mediaRange('bytes=-5', 10), { start: 5, end: 9 });
  assert.deepEqual(mediaRange('bytes=2-', 10), { start: 2, end: 9 });
  for (const range of ['bytes=-', 'bytes=100-', 'bytes=5-2', 'bytes=0-2,3-4', 'bytes=-0'])
    assert.equal(mediaRange(range, 10), undefined);
});
test('folder depth includes nested descendants', () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    parentFolderId: i === 0 || i === 4 ? null : String(i - 1),
  }));
  assert.throws(() => checkMove(rows, '3', '4'), { code: 'FOLDER_DEPTH_EXCEEDED' });
  assert.throws(() => checkMove(rows, '3', '0'), { code: 'CIRCULAR_FOLDER_REFERENCE' });
});
test('central extension allowlist and blocked scripts', () => {
  const list =
    'pdf jpg jpeg png webp gif bmp tif tiff heic avif svg doc docx odt rtf xls xlsx ods csv ppt pptx odp txt md log mp4 mov avi mkv webm mp3 wav aac m4a ogg zip rar 7z psd ai eps fig json xml'.split(
      ' ',
    );
  assert.deepEqual([...formats.keys()].sort(), list.sort());
  for (const ext of list) {
    const rule = formats.get(ext);
    assert.equal(
      ruleFor({ originalname: 'item.' + ext.toUpperCase(), mimetype: rule.mimeType }).extension,
      ext,
    );
    assert.ok(rule.signature && rule.maxSize > 0);
  }
  for (const ext of 'exe bat cmd com msi scr sh ps1 php jsp asp aspx js vbs jar dll docm xlsm pptm unknown'.split(
    ' ',
  ))
    assert.throws(() => ruleFor({ originalname: 'file.' + ext }), {
      code: 'UNSUPPORTED_FILE_EXTENSION',
    });
  for (const ext of 'svg xml md doc zip ai xls'.split(' '))
    assert.equal(formats.get(ext).canPreview, false);
  assert.equal(formats.get('docx').canPreview, true);
  assert.equal(formats.get('pptx').canPreview, true);
});
for (const [extension, main] of Object.entries({
  docx: 'word/document.xml',
  xlsx: 'xl/workbook.xml',
  pptx: 'ppt/presentation.xml',
  odt: 'content.xml',
  ods: 'content.xml',
  odp: 'content.xml',
  fig: 'canvas.fig',
  zip: 'sample.txt',
})) {
  test(extension + ' container checks', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-zip-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const mime = formats.get(extension).mimeType;
    const file = {
      path: path.join(dir, 'input'),
      originalname: 'test.' + extension,
      mimetype: mime,
    };
    const archive = new JSZip();
    archive.file('test.txt', 'test');
    async function validate() {
      const data = await archive.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      fs.writeFileSync(file.path, data);
      return inspect({ ...file, size: data.length });
    }
    if (extension !== 'zip') await assert.rejects(validate(), { code: 'FILE_SIGNATURE_MISMATCH' });
    archive.file(main, extension === 'fig' ? 'fig-kiwi bytes' : '<document/>');
    if (extension.startsWith('od')) archive.file('mimetype', mime);
    else
      archive.file(
        '[Content_Types].xml',
        '<Types><Override PartName="/' + main + '" ContentType="' + mime + '.main+xml"/></Types>',
      );
    assert.equal((await validate()).extension, extension);
    if (extension !== 'zip') {
      archive.file('word/vbaProject.bin', 'macro');
      await assert.rejects(validate(), { code: 'FILE_SIGNATURE_MISMATCH' });
    }
  });
}
test('mock AWS SDK private upload, ranged read, metadata and deletion', async (t) => {
  const s = require('../src/config/env').storage;
  Object.assign(s, { AWS_S3_BUCKET: 'test-only', AWS_REGION: 'us-east-1' });
  const commands = [];
  t.mock.method(require('@aws-sdk/client-s3').S3Client.prototype, 'send', async (command) => {
    commands.push(command.constructor.name);
    const { Body, ACL, Bucket, Range } = command.input;
    assert.equal(ACL, undefined);
    assert.equal(Bucket, 'test-only');
    if (Body) {
      for await (const chunk of Body) assert.ok(chunk.length);
    }
    if (Range) assert.equal(Range, 'bytes=0-2');
    return { Body: Readable.from(['abc']), ContentLength: 3 };
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-mock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'sample');
  fs.writeFileSync(input, 'abc');
  const key = {
    storageProvider: 'S3',
    storageKey: 'projects/' + crypto.randomUUID() + '/documents/' + crypto.randomUUID() + '.txt',
  };
  await store.put(key, input, 3);
  assert.equal(await store.size(key), 3);
  assert.deepEqual(await (await store.stream(key, { start: 0, end: 2 })).toArray(), ['abc']);
  await store.remove(key);
  assert.deepEqual(commands, [
    'PutObjectCommand',
    'HeadObjectCommand',
    'GetObjectCommand',
    'DeleteObjectCommand',
  ]);
  await assert.rejects(store.remove({ ...key, storageKey: '../outside' }), {
    code: 'FILE_STORAGE_UNAVAILABLE',
  });
});
