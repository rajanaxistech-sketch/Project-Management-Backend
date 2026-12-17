import { Request, Response } from 'express';
import { create as disposition } from 'content-disposition';
import archiver from 'archiver';
import { pipeline } from 'node:stream/promises';
import { source } from '../database/data-source';
import { formats, limits } from '../constants/document-types';
import { ApiError } from '../utils/api-error';
import { Library, files } from './document-library.service';
import { cleanName } from '../utils/document-validation';
import { extname } from 'node:path';
import * as store from './document-storage.service';
import { once } from 'node:events';
import type { Readable } from 'node:stream';
export function mediaRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start <= end && start < size) return { start, end };
}
function headers(res: Response, name: string, mime: string, inline = false) {
  res.set({
    'Content-Type': mime,
    'Content-Disposition': disposition(name, { type: inline ? 'inline' : 'attachment' }),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'; media-src 'self'; img-src 'self'",
  });
}
export async function send(
  lib: Library,
  id: string,
  req: Request,
  res: Response,
  preview: boolean,
) {
  const [row] = await files(source.manager, lib.projectId, [id]);
  if (preview && !formats.get(row.extension)?.canPreview)
    throw new ApiError(415, 'Preview not supported.', 'FILE_PREVIEW_NOT_SUPPORTED');
  const media = ['AUDIO', 'VIDEO'].includes(row.fileType);
  if (media) res.set('Accept-Ranges', 'bytes');
  const range =
    media && req.headers.range ? mediaRange(req.headers.range, row.fileSize) : undefined;
  if (media && req.headers.range && !range) {
    res
      .status(416)
      .set('Content-Range', 'bytes */' + row.fileSize)
      .end();
    return;
  }
  const body = await store.stream(row, range);
  try {
    if (!preview) await lib.log(source.manager, 'FILE_DOWNLOADED', row);
  } catch (error) {
    body.destroy();
    throw error;
  }
  headers(res, row.name, row.mimeType, preview);
  if (range)
    res
      .status(206)
      .set('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + row.fileSize);
  res.set('Content-Length', String(range ? range.end - range.start + 1 : row.fileSize));
  try {
    await pipeline(body, res);
  } catch {
    res.destroy();
  }
}
export function zipNames(names: string[]) {
  const used = new Set<string>();
  return names.map((raw) => {
    const name = cleanName(raw),
      ext = extname(name);
    let candidate = name,
      n = 1;
    while (used.has(candidate.toLowerCase()))
      candidate = name.slice(0, -ext.length) + ' (' + ++n + ')' + ext;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}
export async function zip(lib: Library, ids: string[], res: Response) {
  const rows = await files(source.manager, lib.projectId, ids);
  if (rows.reduce((sum, f) => sum + f.fileSize, 0) > limits.maxZipSize)
    throw new ApiError(413, 'Archive size limit exceeded.', 'ZIP_SIZE_LIMIT_EXCEEDED');
  const names = zipNames(rows.map((f) => f.name));
  for (const row of rows)
    if ((await store.size(row)) !== row.fileSize)
      throw new ApiError(503, 'Object unavailable.', 'FILE_STORAGE_UNAVAILABLE');
  await lib.log(source.manager, 'BULK_DOWNLOAD', undefined, { count: rows.length });
  headers(res, 'project-documents.zip', 'application/zip');
  const archive = archiver('zip', { store: true });
  let current: Readable | undefined;
  const stopped = new AbortController();
  const stop = () => {
    stopped.abort();
    current?.destroy();
    archive.abort();
  };
  res.once('close', stop);
  archive.on('warning', (err) => archive.destroy(err));
  const done = pipeline(archive, res).catch(stop);
  try {
    for (const [i, row] of rows.entries()) {
      if (res.destroyed) break;
      current = await store.stream(row);
      if (res.destroyed) {
        current.destroy();
        break;
      }
      current.on('error', (err) => archive.destroy(err));
      const entry = once(archive, 'entry', { signal: stopped.signal });
      archive.append(current, { name: names[i] });
      await entry;
    }
    if (!res.destroyed) await archive.finalize();
  } catch {
    stop();
    res.destroy();
  } finally {
    await done;
    res.off('close', stop);
  }
}
