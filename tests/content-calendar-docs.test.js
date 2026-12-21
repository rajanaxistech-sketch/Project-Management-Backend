const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const collection = require('../postman/collection.json');
const docs = readFileSync('docs/content-calendar-curl.md', 'utf8');
const routes = readFileSync('src/routes/content-calendar.routes.ts', 'utf8');
const folder = collection.item
  .find((i) => i.name === 'Project Management')
  .item.find((i) => i.name === 'Content Calendar V8');
const items = folder.item.flatMap((g) => g.item);
test('V8 Postman and cURL cover the complete calendar router', () => {
  assert.deepEqual(
    folder.item.map((g) => g.item.length),
    [12, 6, 4, 2],
  );
  const covered = new Set();
  for (const item of items) {
    const { request: r } = item;
    const suffix =
      r.url
        .split('/content-calendar')[1]
        .split('?')[0]
        .replace(/{{(contentId|reuploadId)}}/g, ':id') || '/';
    covered.add(r.method + ' ' + suffix);
    assert.ok(item.event.some((e) => e.listen === 'test'));
    assert.ok(item.response.length);
    assert.ok(docs.includes(r.description.split('~~~bash\n')[1].split('\n~~~')[0]), item.name);
    if (r.body?.raw) JSON.parse(r.body.raw);
    for (const response of item.response) if (response.body) JSON.parse(response.body);
  }
  const expected = Array.from(
    routes.matchAll(/router\.(post|get|patch|delete)\(\s*'([^']+)'/g),
    (m) => m[1].toUpperCase() + ' ' + m[2],
  );
  assert.equal(expected.length, 20);
  assert.deepEqual(covered, new Set(expected));
});
test('Postman requires opt-in and skips confirmation during sequencing', () => {
  const [preview, confirm] = folder.item[2].item;
  assert.match(preview.event[0].script.exec.join(' '), /setNextRequest\('Replacement History'\)/);
  assert.match(confirm.event[0].script.exec.join(' '), /skipRequest/);
  assert.ok(docs.includes('/approvals/summary?'));
  assert.ok(docs.includes('/dashboard/content-calendar?'));
});
