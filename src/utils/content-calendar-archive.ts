import { fromBufferPromise } from 'yauzl';
import { crc32 } from 'node:zlib';
import { SaxesParser } from 'saxes';
import JSZip from 'jszip';
import { Workbook } from 'exceljs';
import * as XLSX from 'xlsx';
import { ApiError } from './api-error';

const maxBytes = 24 * 1024 * 1024;
function invalid(): never {
  throw new ApiError(400, 'Invalid, encrypted or unsupported XLSX workbook.', 'INVALID_EXCEL_FILE');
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
export async function readWorkbook(input: Buffer) {
  try {
    const zip = await fromBufferPromise(input, { lazyEntries: true, strictFileNames: true });
    const safe = new JSZip(),
      seen = new Set<string>();
    let size = 0,
      cells = 0,
      nodes = 0,
      sheets = 0;
    if (zip.entryCount > 256) oversized();
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      if (entry.isEncrypted() || seen.has(name) || /vba|macrosheet|activex|\.bin$/i.test(name))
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
      if (/macroEnabled|vbaProject/i.test(xml) && name === '[Content_Types].xml') invalid();
      if (name === 'xl/workbook.xml')
        xml = xml.replace(/<definedNames\b[^>]*>[\s\S]*?<\/definedNames>/g, '');
      const parser = new SaxesParser();
      let depth = 0;
      parser.on('doctype', invalid);
      parser.on('opentag', ({ name: tag, attributes: a }) => {
        if (++nodes > 250000 || ++depth > 64) oversized();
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
    if (!workbook.worksheets.length) invalid();
    return workbook;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    return invalid();
  }
}

async function hasMacroOrEncryption(input: Buffer) {
  try {
    const zip = await fromBufferPromise(input, { lazyEntries: true });
    for await (const entry of zip.eachEntry()) {
      if (entry.isEncrypted() || /vba|macrosheet|activex|\.bin$/i.test(entry.fileName)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export async function readAnyWorkbook(input: Buffer, filename = '') {
  const extMatch = /\.([a-z0-9]+)$/i.exec(filename.trim());
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  if (!ext || ext === 'xlsx') {
    try {
      return await readWorkbook(input);
    } catch (e) {
      if (
        !(e instanceof ApiError) ||
        e.code !== 'INVALID_EXCEL_FILE' ||
        !input.subarray(0,4).equals(Buffer.from([80,75,3,4])) ||
        (await hasMacroOrEncryption(input))
      ) {
        throw e;
      }
      // Fall back to bounded SheetJS reader for valid .xlsx files with benign Excel metadata
    }
  }

  try {
    const parsed = XLSX.read(input, {
      type: 'buffer',
      cellFormula: true,
      cellDates: false,
      WTF: false,
    });

    if (!parsed.SheetNames.length || parsed.SheetNames.length > 10) invalid();

    const workbook = new Workbook();
    let totalCells = 0;

    for (const sheetName of parsed.SheetNames) {
      const src = parsed.Sheets[sheetName];
      if (!src) continue;
      const ws = workbook.addWorksheet(sheetName);
      if (src['!hidden']) ws.state = 'hidden';

      const ref = src['!ref'];
      if (!ref) continue;
      const range = XLSX.utils.decode_range(ref);
      if (range.e.r + 1 > 1020) rowLimit();
      if (range.e.c + 1 > 64) oversized();

      for (const key of Object.keys(src)) {
        if (key.startsWith('!')) continue;
        if (++totalCells > 40000) oversized();
        const cell = src[key] as XLSX.CellObject;
        const pos = XLSX.utils.decode_cell(key);
        const target = ws.getCell(pos.r + 1, pos.c + 1);
        if (cell.f) {
          target.value = { formula: cell.f, result: cell.v as number | string | boolean | Date };
        } else if (cell.v !== undefined) {
          target.value = cell.v as number | string | boolean | Date;
        }
      }
    }

    if (!workbook.worksheets.length) invalid();
    return workbook;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    return invalid();
  }
}
