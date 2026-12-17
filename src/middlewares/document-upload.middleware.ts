import multer from 'multer';
import { mkdtemp, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { limits } from '../constants/document-types';
import { ApiError } from '../utils/api-error';
import { ruleFor } from '../utils/document-validation';

export async function receive<T>(
  req: Request,
  res: Response,
  replace: boolean,
  run: (files: Express.Multer.File[]) => Promise<T>,
) {
  const dir = await mkdtemp(join(tmpdir(), 'pms-doc-'));
  const max = replace ? 1 : limits.maxFiles;
  let total = 0;
  const pending: Promise<void>[] = [];
  try {
    const upload = multer({
      preservePath: true,
      defParamCharset: 'utf8',
      limits: {
        files: max,
        parts: max + 2,
        fields: 2,
        fieldNameSize: 40,
        fieldSize: 10000,
        fileSize: Math.max(limits.maxFileSize, limits.maxVideoSize),
      },
      fileFilter(req, file, cb) {
        try {
          ruleFor(file);
          cb(null, true);
        } catch (e) {
          cb(e as Error);
        }
      },
      storage: {
        _handleFile(req, file, cb) {
          const path = join(dir, randomUUID()),
            maxSize = ruleFor(file).rule.maxSize;
          let size = 0;
          const meter = new Transform({
            transform(chunk, enc, next) {
              size += chunk.length;
              total += chunk.length;
              if (size > maxSize)
                return next(new ApiError(413, 'File too large.', 'FILE_TOO_LARGE'));
              if (total > limits.maxUploadSize)
                return next(
                  new ApiError(413, 'Total upload size exceeded.', 'TOTAL_UPLOAD_SIZE_EXCEEDED'),
                );
              next(null, chunk);
            },
          });
          pending.push(
            pipeline(
              file.stream,
              meter,
              createWriteStream(path, { flags: 'wx', mode: 0o600 }),
            ).then(
              () => cb(null, { path, size }),
              (e) => cb(e),
            ),
          );
        },
        _removeFile(req, file, cb) {
          cb(null);
        },
      },
    }).array(replace ? 'file' : 'files', max);
    await new Promise<void>((resolve, reject) =>
      upload(req, res, (e) => {
        if (!e) return resolve();
        if (e instanceof ApiError) return reject(e);
        const large = e.code === 'LIMIT_FILE_SIZE',
          many = ['LIMIT_FILE_COUNT', 'LIMIT_PART_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(e.code);
        reject(
          new ApiError(
            large || many ? 413 : 400,
            'Invalid multipart upload.',
            large ? 'FILE_TOO_LARGE' : many ? 'UPLOAD_LIMIT_EXCEEDED' : 'FILE_UPLOAD_FAILED',
          ),
        );
      }),
    );
    if (!Array.isArray(req.files) || !req.files.length)
      throw new ApiError(400, 'Select a file.', 'FILE_REQUIRED');
    return await run(req.files);
  } finally {
    await Promise.allSettled(pending);
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
