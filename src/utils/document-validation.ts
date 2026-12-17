import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { storage } from '../config/env';
import { createReadStream } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { SaxesParser } from 'saxes';
import * as zip from 'yauzl';
import { formats, MB } from '../constants/document-types';
import { ApiError } from './api-error';

export function cleanName(raw: string, folder = false) {
  const name = raw.trim().normalize('NFC');
  if (
    !name ||
    name.length > (folder ? 150 : 255) ||
    /[\\/:*?"<>|\p{Cc}\u202a-\u202e\u2066-\u2069\ufffd]/u.test(name) ||
    name.endsWith('.') ||
    /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ||
    /\p{Cs}/u.test(name)
  )
    throw new ApiError(422, 'Invalid name.', folder ? 'INVALID_FOLDER_NAME' : 'INVALID_FILE_NAME');
  return name;
}
export const extensionOf = (name: string) => extname(name).slice(1).toLowerCase();
export function ruleFor(file: Express.Multer.File) {
  const name = cleanName(file.originalname),
    extension = extensionOf(name),
    rule = formats.get(extension);
  if (!rule) throw new ApiError(415, 'Unsupported extension.', 'UNSUPPORTED_FILE_EXTENSION');
  if (
    file.mimetype !== 'application/octet-stream' &&
    !rule.accepted.includes(file.mimetype.toLowerCase())
  )
    throw new ApiError(415, 'Content type does not match extension.', 'INVALID_FILE_TYPE');
  return { name, extension, rule };
}
function check(valid: unknown): asserts valid {
  if (!valid)
    throw new ApiError(415, 'Invalid or mismatched file content.', 'FILE_SIGNATURE_MISMATCH');
}
const documents: Record<string, string> = {
  docx: 'word/document.xml',
  xlsx: 'xl/workbook.xml',
  pptx: 'ppt/presentation.xml',
};
// Inspect central directory and bounded markers only. Never extract entries.
function container(path: string, ext: string, mime: string) {
  return new Promise<void>((resolve, reject) =>
    zip.open(path, { lazyEntries: true, autoClose: false, strictFileNames: true }, (err, z) => {
      if (err || !z) return reject(err);
      const names = new Set<string>();
      let marker = '';
      function fail(e: unknown) {
        z.close();
        reject(e);
      }
      z.on('error', fail);
      z.on('entry', (e: zip.Entry) => {
        const n = e.fileName;
        if (names.size >= 20000 || names.has(n) || (/vbaProject\.bin$/i.test(n) && ext !== 'zip'))
          return fail(Error());
        names.add(n);
        if (
          n !==
          (ext.startsWith('od')
            ? 'mimetype'
            : documents[ext]
              ? '[Content_Types].xml'
              : ext === 'fig'
                ? 'canvas.fig'
                : null)
        )
          return z.readEntry();
        if (ext !== 'fig' && e.uncompressedSize > MB) return fail(Error());
        z.openReadStream(e, (error, stream) => {
          if (error) return fail(error);
          let size = 0;
          stream
            .on('error', fail)
            .on('data', (b: Buffer) => {
              size += b.length;
              if (ext === 'fig') {
                marker += b.toString('latin1', 0, 8);
                stream.destroy();
                z.readEntry();
                return;
              }
              if (size > MB) {
                stream.destroy();
                return fail(Error());
              }
              marker += b.toString('latin1');
            })
            .on('end', () => z.readEntry());
        });
      });
      z.on('end', () => {
        z.close();
        try {
          if (ext === 'fig') check(marker.startsWith('fig-kiwi'));
          else if (ext.startsWith('od')) check(marker === mime && names.has('content.xml'));
          else if (ext !== 'zip') {
            const parser = new SaxesParser();
            let matches = false;
            parser.on('doctype', () => check(false));
            parser.on('opentag', (tag) => {
              if (
                tag.name === 'Override' &&
                tag.attributes.PartName === '/' + documents[ext] &&
                tag.attributes.ContentType === mime + '.main+xml'
              )
                matches = true;
            });
            parser.write(marker).close();
            check(matches && names.has(documents[ext]) && !/macroenabled/i.test(marker));
          }
          resolve();
        } catch (e) {
          reject(e);
        }
      });
      z.readEntry();
    }),
  );
}
async function signature(
  path: string,
  extension: string,
  kind: string,
  mime: string,
  size: number,
) {
  const f = await open(path, 'r');
  const head = Buffer.alloc(Math.min(size, 65536)),
    tail = Buffer.alloc(Math.min(size, 2048));
  try {
    await f.read(head, 0, head.length, 0);
    await f.read(tail, 0, tail.length, size - tail.length);
  } finally {
    await f.close();
  }
  const start = head.toString('latin1');
  check(!/^(MZ|\x7fELF|#!|<\?php)/i.test(start));
  if (kind === 'container' || (kind === 'fig' && start.startsWith('PK'))) {
    check(/^PK[\x03\x05][\x04\x06]/.test(start));
    return container(path, extension, mime);
  }
  if (kind === 'fig') return check(start.startsWith('fig-kiwi'));
  if (kind === 'pdf' || (kind === 'ai' && start.startsWith('%PDF-')))
    return check(/^%PDF-\d\.\d/.test(start) && tail.includes('%%EOF'));
  if (kind === 'eps' || kind === 'ai')
    return check(start.startsWith('%!PS-Adobe-') && /EPSF|Illustrator/.test(start));
  if (kind === 'rtf')
    return check(start.startsWith('{\\rtf') && tail.toString().trimEnd().endsWith('}'));
  if (kind === 'ole') {
    check(start.startsWith('\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'));
    const marker = (
      { doc: 'WordDocument', xls: 'Workbook', ppt: 'PowerPoint Document' } as Record<string, string>
    )[extension];
    const data = await readFile(path);
    return check(
      data.includes(Buffer.from(marker + '\0', 'utf16le')) &&
        !data.includes(Buffer.from('_VBA_PROJECT', 'utf16le')),
    );
  }
  if (['text', 'json', 'xml'].includes(kind)) {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const parser = new SaxesParser();
    let root = '',
      json = '';
    parser.on('doctype', () => check(false));
    parser.on('opentag', (t) => {
      root ||= t.name;
    });
    function consume(s: string) {
      check(!/[\p{Cc}]/u.test(s.replace(/[\t\r\n]/g, '')));
      if (kind === 'xml') parser.write(s);
      if (kind === 'json') json += s;
    }
    for await (const part of createReadStream(path))
      consume(decoder.decode(part, { stream: true }));
    consume(decoder.decode());
    if (kind === 'json') JSON.parse(json);
    if (kind === 'xml') {
      parser.close();
      if (extension === 'svg') check(root === 'svg');
    }
    return;
  }
  check(!start.startsWith('PK\x03\x04'));
  const detected = (await fileTypeFromBuffer(head))?.ext;
  check(
    detected === kind ||
      (kind === 'ogg' && ['oga', 'opus', 'spx'].includes(detected || '')) ||
      (kind === 'png' && detected === 'apng'),
  );
  if (kind === 'jpg')
    check(
      size > 20 && head.includes(Buffer.from([255, 218])) && tail.includes(Buffer.from([255, 217])),
    );
  if (kind === 'png')
    check(
      size >= 45 &&
        tail.includes('IEND') &&
        head.toString('ascii', 12, 16) === 'IHDR' &&
        head.readUInt32BE(16) > 0 &&
        head.readUInt32BE(20) > 0,
    );
  if (kind === 'gif') check(size > 13 && tail.at(-1) === 59);
  if (kind === 'webp') check(head.readUInt32LE(4) + 8 === size);
}
export async function inspect(file: Express.Multer.File) {
  const { name, extension, rule } = ruleFor(file);
  if (!file.size) throw new ApiError(422, 'Empty file.', 'FILE_REQUIRED');
  if (file.size > rule.maxSize) throw new ApiError(413, 'File too large.', 'FILE_TOO_LARGE');
  try {
    await signature(file.path, extension, rule.signature, rule.mimeType, file.size);
  } catch {
    check(false);
  }
  if (storage.DOCUMENT_SCANNER_PATH) {
    try {
      await promisify(execFile)(storage.DOCUMENT_SCANNER_PATH, [file.path], {
        windowsHide: true,
        timeout: 60000,
        maxBuffer: 65536,
      });
    } catch (e) {
      if ((e as { code?: number }).code === 1)
        throw new ApiError(422, 'Scanner rejected the file.', 'FILE_QUARANTINED');
      throw new ApiError(503, 'Required file scan failed.', 'FILE_SCAN_FAILED');
    }
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file.path)) hash.update(chunk);
  return {
    originalName: name,
    extension,
    fileType: rule.fileType,
    mimeType: rule.mimeType,
    fileSize: file.size,
    checksum: hash.digest('hex'),
  };
}
