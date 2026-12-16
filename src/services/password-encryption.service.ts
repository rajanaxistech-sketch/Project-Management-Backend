import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { PasswordNonce, ProjectPassword } from '../entities/password.entity';
import { ApiError } from '../utils/api-error';
import { encryptionSetting } from '../config/env';
type Identity = Pick<ProjectPassword, 'id' | 'projectId'>;
type Sealed = Pick<
  ProjectPassword,
  'encryptedPassword' | 'passwordIv' | 'passwordAuthTag' | 'keyVersion'
>;
function unavailable(): never {
  throw new ApiError(503, 'Credential operation unavailable.', 'CREDENTIAL_OPERATION_FAILED');
}
export function validateEncryptionConfiguration(
  version = encryptionSetting('PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION'),
) {
  if (!version || !/^v[1-9]\d{0,10}$/.test(version)) unavailable();
  const value = encryptionSetting('PASSWORD_ENCRYPTION_KEY_' + version.toUpperCase());
  if (!value) unavailable();
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) unavailable();
  return { key, keyVersion: version };
}
const aad = (p: Identity) =>
  Buffer.from('project-password:' + p.projectId.toLowerCase() + ':' + p.id.toLowerCase());
// Caller holds the shared access write lock, serializing reservations across instances.
export async function encryptCredential(
  m: EntityManager,
  p: Identity,
  value: string,
): Promise<Sealed> {
  const { key, keyVersion } = validateEncryptionConfiguration();
  const fingerprint = createHash('sha256').update(key).digest('hex');
  if ((await m.countBy(PasswordNonce, { fingerprint })) >= 1000000) unavailable();
  const iv = randomBytes(12);
  await m.insert(PasswordNonce, { fingerprint, nonce: iv.toString('hex') });
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(p));
  const encryptedPassword = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]).toString(
    'base64',
  );
  return {
    encryptedPassword,
    passwordIv: iv.toString('base64'),
    passwordAuthTag: cipher.getAuthTag().toString('base64'),
    keyVersion,
  };
}
export function decryptCredential(p: Identity & Sealed) {
  try {
    const { key } = validateEncryptionConfiguration(p.keyVersion);
    const decode = (s: string) => {
      const b = Buffer.from(s, 'base64');
      if (b.toString('base64') !== s) unavailable();
      return b;
    };
    const iv = decode(p.passwordIv);
    if (iv.length !== 12) unavailable();
    const cipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    cipher.setAAD(aad(p));
    cipher.setAuthTag(decode(p.passwordAuthTag));
    return Buffer.concat([cipher.update(decode(p.encryptedPassword)), cipher.final()]).toString(
      'utf8',
    );
  } catch {
    unavailable();
  }
}
