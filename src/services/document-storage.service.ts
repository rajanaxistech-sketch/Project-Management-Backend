import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { join, dirname } from 'node:path';
import { storage as s } from '../config/env';
import { DocumentFile, DocumentCleanup } from '../entities/document.entity';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';
import { source } from '../database/data-source';

export type Stored = Pick<DocumentFile, 'storageKey' | 'storageProvider'>;
let client: S3Client;
function aws() {
  if (!s.AWS_S3_BUCKET) throw Error();
  return (client ??= new S3Client({
    region: s.AWS_REGION || undefined,
    credentials:
      s.AWS_ACCESS_KEY_ID && s.AWS_SECRET_ACCESS_KEY
        ? {
            accessKeyId: s.AWS_ACCESS_KEY_ID,
            secretAccessKey: s.AWS_SECRET_ACCESS_KEY,
            sessionToken: s.AWS_SESSION_TOKEN,
          }
        : undefined,
  }));
}
async function access<T>(
  obj: Stored,
  local: (path: string) => Promise<T>,
  remote: (params: { Bucket: string; Key: string }) => Promise<T>,
) {
  try {
    if (!/^projects\/[\da-f-]{36}\/documents\/[\da-f-]{36}\.[a-z0-9]+$/.test(obj.storageKey))
      throw Error();
    if (obj.storageProvider === 'LOCAL')
      return await local(join(s.LOCAL_STORAGE_PATH, obj.storageKey));
    if (obj.storageProvider !== 'S3') throw Error();
    return await remote({ Bucket: s.AWS_S3_BUCKET!, Key: obj.storageKey });
  } catch {
    throw new ApiError(503, 'Private storage unavailable.', 'FILE_STORAGE_UNAVAILABLE');
  }
}
export function put(obj: Stored, path: string, size: number) {
  return access(
    obj,
    async (target) => {
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await pipeline(
        createReadStream(path),
        createWriteStream(target, { flags: 'wx', mode: 0o600 }),
      );
    },
    async (p) => {
      const body = createReadStream(path);
      try {
        await aws().send(
          new PutObjectCommand({ ...p, Body: body, ContentLength: size, IfNoneMatch: '*' }),
        );
      } finally {
        body.destroy();
      }
    },
  );
}
export function stream(obj: Stored, range?: { start: number; end: number }) {
  return access<Readable>(
    obj,
    async (path) => {
      await stat(path);
      return createReadStream(path, range);
    },
    async (p) => {
      const result = await aws().send(
        new GetObjectCommand({
          ...p,
          Range: range ? 'bytes=' + range.start + '-' + range.end : undefined,
        }),
      );
      if (!(result.Body instanceof Readable)) throw Error();
      return result.Body;
    },
  );
}
export function size(obj: Stored) {
  return access(
    obj,
    async (path) => (await stat(path)).size,
    async (p) => (await aws().send(new HeadObjectCommand(p))).ContentLength!,
  );
}
export function remove(obj: Stored) {
  return access(
    obj,
    (path) => rm(path, { force: true }),
    async (p) => {
      await aws().send(new DeleteObjectCommand(p));
    },
  );
}
// Only retire keys with a committed cleanup intent and no live or trashed reference.
export async function cleanup(objects: Stored[]) {
  for (const obj of objects) {
    try {
      const where = { storageKey: obj.storageKey };
      if (
        !(await source.manager.existsBy(DocumentCleanup, where)) ||
        (await source.manager.findOne(DocumentFile, { where, withDeleted: true }))
      )
        continue;
      await remove(obj);
      await source.manager.delete(DocumentCleanup, where);
    } catch (err) {
      logger.error('DOCUMENT_STORAGE', 'Document cleanup pending. Review document_cleanup.', {
        storageKey: obj.storageKey,
        err,
      });
    }
  }
}
