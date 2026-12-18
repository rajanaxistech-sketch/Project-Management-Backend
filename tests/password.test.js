const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
require('ts-node/register/transpile-only');
const v = require('../src/validators/password.validator');
const {
  encryptCredential,
  decryptCredential,
  validateEncryptionConfiguration,
} = require('../src/services/password-encryption.service');
const key = () => randomBytes(32).toString('base64');
const identity = { id: randomUUID(), projectId: randomUUID() };
const valid = { username: 'Case', categoryId: randomUUID(), password: '  Ω  ' };
for (const name of [null, undefined, '', '   ', 'A', 'x'.repeat(151), 42])
  test('Category rejects ' + String(name).slice(0, 8), () =>
    assert.equal(v.category.safeParse({ name, link: 'https://example.com' }).success, false),
  );
test('Category normalization and strict update', () => {
  assert.equal(v.categoryEdit.parse({ name: '  C++   & Co.  ' }).name, 'C++ & Co.');
  assert.throws(() => v.category.parse({ name: 'Test', isActive: false }));
});
for (const [field, value] of Object.entries({
  username: ' ',
  password: '',
  categoryId: null,
  accessAs: 'x'.repeat(101),
  comments: 'x'.repeat(2001),
  twoFactorStatus: 'YES',
  accessGivenTo: [{ externalName: 'Test' }, { externalName: 'test' }],
  forwardedTo: [{ userId: identity.id, externalName: 'Name' }],
}))
  test('Reject invalid ' + field, () =>
    assert.throws(() => v.create.parse({ ...valid, [field]: value })),
  );
test('Strict metadata and password inputs', () => {
  for (const field of [
    'projectId',
    'id',
    'password',
    'encryptedPassword',
    'passwordIv',
    'passwordAuthTag',
    'createdBy',
    'keyVersion',
    'isActive',
  ])
    assert.throws(() => v.edit.parse({ username: 'ok', [field]: 'x' }));
  for (const field of ['username', 'categoryId', 'password'])
    assert.throws(() => v.create.parse({ ...valid, [field]: undefined }));
  assert.equal(v.create.parse(valid).password, valid.password);
  assert.throws(() => v.replace.parse({ currentPassword: 'ok', newPassword: 'x'.repeat(1025) }));
  assert.throws(() => v.list.parse({ limit: 101 }));
  assert.throws(() => v.audit.parse({ from: '2027-01-01T00:00:00Z', to: '2026-01-01T00:00:00Z' }));
});
test('Mock category dependency failures abort the operation', async () => {
  const { getPasswordCategoryUsage } = require('../src/services/password-category.service');
  await assert.rejects(
    getPasswordCategoryUsage(
      {
        createQueryBuilder() {
          throw Error('offline');
        },
      },
      identity.projectId,
      [identity.id],
    ),
    /offline/,
  );
});
test('AES-GCM real crypto with mock nonce storage, rotation and tampering', async () => {
  process.env.PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION = 'v1';
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = '';
  assert.throws(() => validateEncryptionConfiguration());
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = 'bad';
  assert.throws(() => validateEncryptionConfiguration());
  const original = key();
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = original;
  const m = { countBy: async () => 0, insert: async () => {} };
  const seal = async () => ({
    ...identity,
    ...(await encryptCredential(m, identity, valid.password)),
  });
  const a = await seal(),
    b = await seal();
  assert.equal(decryptCredential(a), valid.password);
  assert.notEqual(a.passwordIv, b.passwordIv);
  assert.notEqual(a.encryptedPassword, b.encryptedPassword);
  for (const field of ['encryptedPassword', 'passwordIv', 'passwordAuthTag', 'id', 'projectId'])
    assert.throws(() =>
      decryptCredential({
        ...a,
        [field]: field.endsWith('Id') || field === 'id' ? randomUUID() : b[field],
      }),
    );
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = key();
  assert.throws(() => decryptCredential(a));
  process.env.PASSWORD_ENCRYPTION_KEY_V1 = original;
  process.env.PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION = 'v2';
  process.env.PASSWORD_ENCRYPTION_KEY_V2 = key();
  assert.equal((await seal()).keyVersion, 'v2');
  assert.equal(decryptCredential(a), valid.password);
  await assert.rejects(encryptCredential({ ...m, countBy: async () => 1000000 }, identity, 'x'));
});

test('V6 login links and protected category fields', () => {
  const name = 'Gmail',
    link = 'https://accounts.google.com/login?hl=en';
  for (const bad of [
    null,
    undefined,
    123,
    '',
    'https://',
    'https:///example.com',
    'javascript:alert(1)',
    'data:,test',
    'file:///tmp',
    'vbscript:x',
    'http://example.com',
    'https://bad_host',
    'https://user:pw@example.com',
    'https://example.org/%00',
    link + '&access_token=x',
    link + '#session_id=x',
    link + '&%70assword=x',
    link + '%26apiKey=x',
    link + '#id_token=x',
    link + 'x'.repeat(2048),
    link + '\n',
  ])
    assert.throws(() => v.category.parse({ name, link: bad }));
  assert.equal(v.category.parse({ name, link: ' ' + link + ' ' }).link, link);
  for (const extra of [
    { projectId: identity.projectId },
    { createdBy: identity.id },
    { isActive: false },
    { id: identity.id },
    { name: 'a\tb' },
  ])
    assert.throws(() => v.category.parse({ name, link, ...extra }));
  assert.throws(() => v.categoryEdit.parse({}));
  assert.throws(() => v.create.parse({ ...valid, link }));
  assert.throws(() => v.edit.parse({ link }));
});
