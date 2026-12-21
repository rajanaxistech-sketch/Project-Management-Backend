import { fromBufferPromise } from 'yauzl';
import { crc32 } from 'node:zlib';
import { SaxesParser } from 'saxes';
import JSZip from 'jszip';
import { Workbook } from 'exceljs';

import { ApiError } from './api-error';

const maxBytes = 24 * 1024 * 1024;
function invalid(): never {
  throw new ApiError(
    400,
    'Invalid, encrypted or unsupported Excel workbook.',
    'INVALID_EXCEL_FILE',
  );
}
function oversized(): never {
  throw new ApiError(
    413,
    'Workbook exceeds the expanded size or cell limit.',
    'EXCEL_FILE_TOO_LARGE',
  );
}
function rowLimit(): never {
  throw new ApiError(422, 'Maximum 1000 content rows.', 'EXCEL_ROW_LIMIT_EXCEEDED');
}
function address(value: string) {
  const match = /^([A-Z]{1,2})([1-9]\d*)$/.exec(value);
  if (!match || (match[1].length === 2 && match[1] > 'BL')) invalid();
  if (Number(match[2]) > 1020) rowLimit();
}
// Repack only bounded, CRC-checked parts so the second ZIP reader cannot interpret
// alternate paths, directory records or unvalidated embedded objects.
export async function readWorkbook(input: Buffer, macro = false) {
  try {
    const deadline = Date.now() + 15000;
    const zip = await fromBufferPromise(input, { lazyEntries: true, strictFileNames: true });
    const safe = new JSZip(),
      seen = new Set<string>();
    let size = 0,
      cells = 0,
      nodes = 0,
      sheets = 0;
    if (zip.entryCount > 256) oversized();
    for await (const entry of zip.eachEntry()) {
      if (Date.now() > deadline) oversized();
      const name = entry.fileName;
      if (
        entry.isEncrypted() ||
        seen.has(name) ||
        (!macro && /vba|macrosheet|activex|\.bin$/i.test(name))
      )
        invalid();
      seen.add(name);
      if (size + entry.uncompressedSize > maxBytes) oversized();
      const chunks: Buffer[] = [];
      for await (const chunk of await zip.openReadStreamPromise(entry)) {
        size += chunk.length;
        if (size > maxBytes) oversized();
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (crc32(bytes) !== entry.crc32) invalid();
      if (
        !/^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/(?:sheet\d+\.xml|_rels\/sheet\d+\.xml\.rels)))$/.test(
          name,
        )
      )
        continue;
      let xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!macro && /macroEnabled|vbaProject/i.test(xml) && name === '[Content_Types].xml')
        invalid();
      if (name === 'xl/workbook.xml')
        xml = xml.replace(/<definedNames\b[^>]*>[\s\S]*?<\/definedNames>/g, '');
      const parser = new SaxesParser();
      let depth = 0;
      parser.on('doctype', invalid);
      parser.on('opentag', ({ name: tag, attributes: a }) => {
        if (++nodes > 250000 || (nodes % 1024 === 0 && Date.now() > deadline) || ++depth > 64)
          oversized();
        if (tag === 'definedName' || (tag === 'workbookProtection' && a.workbookPassword))
          invalid();
        if (
          tag === 'sheet' &&
          (++sheets > 10 || !(Number(a.sheetId) > 0 && Number(a.sheetId) <= 10000))
        )
          invalid();
        if (tag === 'row' && (!Number.isInteger(+a.r) || +a.r < 1 || +a.r > 1020)) rowLimit();
        if (tag === 'c') {
          if (++cells > 40000) oversized();
          address(a.r);
        }
        if (tag === 'dimension' || tag === 'hyperlink') a.ref.split(':').forEach(address);
        if (tag === 'col' && Number(a.max) > 64) oversized();
      });
      parser.on('closetag', () => {
        depth--;
      });
      parser.write(xml).close();
      safe.file(name, xml);
    }
    if (
      !sheets ||
      !safe.file('[Content_Types].xml') ||
      !safe.file('xl/workbook.xml') ||
      !safe.file('xl/_rels/workbook.xml.rels')
    )
      invalid();
    const workbook = new Workbook();
    await workbook.xlsx.load(await safe.generateAsync({ type: 'arraybuffer' }), {
      ignoreNodes: [
        'dataValidations',
        'mergeCells',
        'conditionalFormatting',
        'cols',
        'drawing',
        'sheetViews',
        'autoFilter',
      ],
    });
    if (Date.now() > deadline) oversized();
    if (!workbook.worksheets.length) invalid();
    return workbook;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    return invalid();
  }
}

export function readAnyWorkbook(input: Buffer, filename = '') {
  if (filename && !/\.xls[xm]$/i.test(filename))
    throw new ApiError(415, 'Use XLSX or XLSM.', 'UNSUPPORTED_EXCEL_FORMAT');
  return readWorkbook(input, /\.xlsm$/i.test(filename));
}
