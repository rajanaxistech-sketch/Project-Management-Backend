import { randomUUID } from 'node:crypto';
import { Workbook, ValueType } from 'exceljs';
import { EntityManager, In } from 'typeorm';
import { z } from 'zod';
import { ApiError } from '../utils/api-error';
import { ContentCalendar as Content } from '../entities/content-calendar.entity';
import { formats, primaryStatuses, label } from '../constants/content-calendar';
import { create, upload, codes } from '../validators/content-calendar.validator';
import { prepare, audit } from './content-calendar.service';
import {
  cellValue,
  detect,
  excelDate,
  excelTime,
  fields,
  headers,
} from '../utils/content-calendar-excel';
import { readAnyWorkbook } from '../utils/content-calendar-archive';

type Options = z.infer<typeof upload>;
type Candidate = ReturnType<typeof prepare>;
type Issue = { rowNumber: number; field: string; message: string; code?: string };
const normalize = (s: unknown) =>
  typeof s === 'string' ? s.trim().replace(/\s+/g, '_').toUpperCase() : s;
export async function parseExcel(
  buffer: Buffer,
  options: Options,
  projectId: string,
  user: string,
  filename = '',
) {
  const book = await readAnyWorkbook(buffer, filename);
  const { sheet, start, map } = detect(book.worksheets);
  const errors: Issue[] = [],
    warnings: Issue[] = [];
  const rows: { rowNumber: number; input: Record<string, unknown>; candidate?: Candidate }[] = [];
  let textSize = 0;
  for (let rowNumber = start; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    if (!row.hasValues) continue;
    const input: Record<string, unknown> = {
      timezone: options.timezone,
      platform: options.platform,
    };
    const before = errors.length;
    row.eachCell((cell) => {
      if (cell.type === ValueType.Formula && [...map.values()].includes(Number(cell.col)))
        errors.push({
          rowNumber,
          field: fields.find((k) => map.get(k) === Number(cell.col)) ?? cell.address,
          message: 'Formula cells are unsupported.',
          code: 'EXCEL_UNSUPPORTED_FORMULA',
        });
    });
    for (const key of fields) {
      const value = cellValue(row.getCell(map.get(key)!), key);
      if (typeof value === 'string') {
        textSize += value.length;
        if (value.length > 32767 || textSize > 12000000)
          throw new ApiError(413, 'Excel text limit exceeded.', 'EXCEL_FILE_TOO_LARGE');
      }
      if (value === null && !errors.slice(before).some((e) => e.field === key))
        errors.push({ rowNumber, field: key, message: 'Unsupported Excel cell.' });
      if (value !== undefined && !(typeof value === 'string' && !value.trim())) input[key] = value;
    }
    const publicationColumn = map.get('publishedAt');
    if (publicationColumn) {
      const actual = cellValue(row.getCell(publicationColumn), 'publishedAt');
      if (actual !== undefined) input.publishedAt = actual;
    }
    if (Object.keys(input).length === 2 && before === errors.length) continue;
    if (rows.length >= 1000)
      throw new ApiError(422, 'Maximum 1000 records.', 'EXCEL_ROW_LIMIT_EXCEEDED');
    input.publishDate = excelDate(input.publishDate, !!book.properties.date1904);
    input.publishTime = excelTime(input.publishTime);
    input.format = normalize(input.format);
    const rawStatus = normalize(input.status);
    input.status = rawStatus ?? 'PLANNED';
    const parsed = create.safeParse(input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        errors.push({
          rowNumber,
          field: String(issue.path[0]),
          code: codes[String(issue.path[0])],
          message: issue.message,
        });
    } else if (parsed.data.status === 'PUBLISHED' && !parsed.data.publishedAt) {
      if (options.confirmScheduledPublication !== 'true')
        warnings.push({
          rowNumber,
          field: 'publishedAt',
          message:
            'Actual publication unknown. Review date will remain null unless you confirm the scheduled time.',
        });
      else if (parsed.data.scheduledAt > new Date())
        errors.push({
          rowNumber,
          field: 'publishedAt',
          message: 'Publication cannot be in the future.',
        });
      else parsed.data.publishedAt = parsed.data.scheduledAt;
    }
    const candidate =
      parsed.success && before === errors.length
        ? prepare(parsed.data, projectId, user, 'EXCEL')
        : undefined;
    rows.push({ rowNumber, input, candidate });
  }
  if (!rows.length)
    throw new ApiError(422, 'Workbook contains no content.', 'EXCEL_NO_VALID_RECORDS');
  return { rows, errors, warnings, options, projectId };
}
const identity = (c: Pick<Content, 'headlineHash' | 'scheduledAt'>) =>
  c.headlineHash + ':' + c.scheduledAt.getTime();
export async function processExcel(
  m: EntityManager,
  data: Awaited<ReturnType<typeof parseExcel>>,
  commit: boolean,
  replace = false,
  batchId?: string,
) {
  const { rows, errors, warnings, projectId, options } = data;
  const candidates = rows.flatMap((r) => (r.candidate ? [r.candidate] : []));
  const seen = new Set<string>();
  for (let i = 0; !replace && i < candidates.length; i += 400) {
    const batch = candidates.slice(i, i + 400);
    const matches = await m.find(Content, {
      select: { headlineHash: true, scheduledAt: true },
      where: {
        projectId,
        platform: options.platform,
        headlineHash: In(batch.map((c) => c.headlineHash)),
        scheduledAt: In(batch.map((c) => c.scheduledAt)),
      },
    });
    for (const match of matches) seen.add(identity(match));
  }
  const valid: Candidate[] = [],
    duplicates: { rowNumber: number; message: string }[] = [];
  const preview = rows.map(({ rowNumber, input, candidate }) => {
    let validationStatus = 'INVALID';
    if (candidate) {
      const key = identity(candidate);
      if (seen.has(key)) {
        validationStatus = 'DUPLICATE';
        duplicates.push({
          rowNumber,
          message: 'Content already exists in this project or workbook.',
        });
      } else {
        seen.add(key);
        valid.push(candidate);
        validationStatus = 'VALID';
      }
    }
    const { publishDate, publishTime, format, focus, headline, status } = input;
    return {
      rowNumber,
      publishDate,
      publishTime,
      format,
      focus,
      headline,
      status,
      driveLocation: candidate?.link ?? null,
      validationStatus,
    };
  });
  const summary = {
    totalRows: rows.length,
    validRows: valid.length,
    invalidRows: rows.length - candidates.length,
    duplicateRows: duplicates.length,
    errors,
    duplicates,
    warnings,
  };
  if (!commit)
    return {
      ...summary,
      canImport: valid.length > 0,
      preview: replace ? preview.slice(0, 50) : preview,
    };
  if (!valid.length || (options.importMode === 'ALL_OR_NOTHING' && rows.length !== valid.length)) {
    const code = errors.some((e) => e.code === 'EXCEL_UNSUPPORTED_FORMULA')
      ? 'EXCEL_UNSUPPORTED_FORMULA'
      : !errors.length
        ? 'EXCEL_DUPLICATE_RECORDS'
        : !valid.length
          ? 'EXCEL_NO_VALID_RECORDS'
          : 'EXCEL_INVALID_ROWS';
    throw new ApiError(422, 'Import rejected. Review the reported rows.', code, {
      ...summary,
      importedRows: 0,
      skippedRows: rows.length,
    });
  }
  // Stay below the SQL Server parameter limit even with all optional columns.
  for (let i = 0; i < valid.length; i += 75) {
    const chunk = valid.slice(i, i + 75);
    const inserted = chunk.map((r) => ({ ...r, id: randomUUID() }));
    await m.insert(Content, inserted);
    await audit(m, inserted, chunk[0].createdBy, 'IMPORT', batchId);
  }
  return { ...summary, importedRows: valid.length, skippedRows: rows.length - valid.length };
}

export async function workbook(project: string, rows: Content[] = [], range = '') {
  if (rows.length > 1000)
    throw new ApiError(422, 'Narrow the export to 1000 records.', 'EXCEL_ROW_LIMIT_EXCEEDED');
  const book = new Workbook();
  const sheet = book.addWorksheet('Calendar', { views: [{ state: 'frozen', ySplit: 6 }] });
  sheet.columns = [3, 20, 14, 17, 26, 42, 36, 26, 20, 50, 34, 38].map((width) => ({
    width,
    style: { alignment: { vertical: 'top', wrapText: true } },
  }));
  for (const [n, value] of [
    [2, project + ' Content Calendar'],
    [3, ('Calendar ' + range).trim()],
    [
      5,
      'Enter local publishing times in Europe/London unless another timezone is selected on import. Use one row per post.',
    ],
  ] as const) {
    sheet.mergeCells('B' + n + ':L' + n);
    const cell = sheet.getCell('B' + n);
    cell.value = value;
    cell.font = { bold: n === 2, size: n === 2 ? 18 : 11, color: { argb: 'FF104D3A' } };
    sheet.getRow(n).height = n === 2 ? 30 : 21;
  }
  sheet.autoFilter = 'B6:L6';
  sheet.getRow(6).height = 30;
  fields.forEach((key, i) => {
    const cell = sheet.getRow(6).getCell(i + 2);
    cell.value = headers[key];
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF114D39' } };
  });
  sheet.getColumn(2).numFmt = 'ddd dd mmm yy';
  sheet.getColumn(3).numFmt = 'hh:mm';
  for (let i = 7; i <= 1006; i++) {
    for (const [col, values] of [
      [4, formats],
      [9, primaryStatuses],
    ] as const)
      sheet.getRow(i).getCell(col).dataValidation = {
        type: 'list',
        allowBlank: col === 9,
        showErrorMessage: true,
        formulae: [
          '"' +
            values
              .map((v) => label(v).replace(' Brief', ' brief').replace(' Design', ' design'))
              .join(',') +
            '"',
        ],
      };
  }
  rows.forEach((record, index) => {
    const row = sheet.getRow(index + 7);
    row.height = 64;
    fields.forEach((key, i) => {
      const value = record[key];
      const cell = row.getCell(i + 2);
      if (key === 'publishDate') cell.value = new Date(value + 'T00:00:00Z');
      else if (key === 'publishTime')
        cell.value =
          (+record.publishTime.slice(0, 2) * 60 + +record.publishTime.slice(3, 5)) / 1440;
      else if (key === 'format' || key === 'status') cell.value = label(value!);
      else cell.value = value;
    });
  });
  return book.xlsx.writeBuffer();
}
