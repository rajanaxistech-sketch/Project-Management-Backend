import { Workbook, Worksheet } from 'exceljs';
import { normalize, priorities, statuses } from '../constants/action-tracker';
import { ApiError } from './api-error';
import { readAnyWorkbook } from './content-calendar-archive';
import { cellValue, excelDate } from './content-calendar-excel';
const headers = {
  flag: 'Flag',
  referenceNo: 'Ref',
  action: 'Action',
  businessUnit: 'Project / BU',
  person: 'Person',
  owner: 'Owner',
  dueDate: 'Due Date',
  priority: 'Priority',
  status: 'Status',
  whyItMatters: 'Why it matters',
  dateRaised: 'Date Raised',
  notes: 'Notes / Update',
};
type Key = keyof typeof headers;
const keys = Object.keys(headers) as Key[];
const header = (s: string) => normalize(s).replace(/\s*\/\s*/g, '/');
const HEADER_ALIASES: Record<Key, string[]> = {
  flag: ['flag'],
  referenceNo: ['ref', 'ref #', 'reference', 'reference no', 'reference number'],
  action: ['action', 'action item', 'task', 'title'],
  businessUnit: ['project/bu', 'project', 'bu', 'business unit', 'department'],
  person: ['person', 'contact', 'stakeholder', 'requested by'],
  owner: ['owner', 'action owner', 'assigned to', 'responsible'],
  dueDate: ['due date', 'target date', 'deadline'],
  priority: ['priority', 'urgency'],
  status: ['status', 'state', 'progress'],
  whyItMatters: ['why it matters', 'impact', 'reason', 'context'],
  dateRaised: ['date raised', 'raised date', 'created date', 'start date'],
  notes: ['notes/update', 'notes', 'update', 'updates', 'comments'],
};
const PRIORITY_SYNONYMS: Record<string, string> = {
  P0: 'CRITICAL',
  URGENT: 'CRITICAL',
  BLOCKER: 'CRITICAL',
  P1: 'HIGH',
  P2: 'MEDIUM',
  NORMAL: 'MEDIUM',
  P3: 'LOW',
};
const STATUS_SYNONYMS: Record<string, string> = {
  OPEN: 'NOT_STARTED',
  PENDING: 'NOT_STARTED',
  TODO: 'NOT_STARTED',
  TO_DO: 'NOT_STARTED',
  NEW: 'NOT_STARTED',
  ACTIVE: 'IN_PROGRESS',
  WORKING: 'IN_PROGRESS',
  WIP: 'IN_PROGRESS',
  DONE: 'COMPLETED',
  CLOSED: 'COMPLETED',
  RESOLVED: 'COMPLETED',
  CANCELED: 'CANCELLED',
  HOLD: 'ON_HOLD',
  PAUSED: 'ON_HOLD',
};
function isPlaceholderMetadata(value: string) {
  const v = value.trim();
  if (!v) return true;
  if (v.startsWith('←')) return true;
  if (/^(<[^>]+>|\[[^\]]+\]|n\/a|none|tbd)$/i.test(v)) return true;
  return false;
}
const essential: Key[] = ['action', 'person', 'owner', 'dueDate', 'priority', 'dateRaised'];
function detect(sheets: Worksheet[]) {
  let matched = false;
  for (const sheet of sheets.filter((s) => s.state === 'visible')) {
    for (let n = 1; n <= Math.min(sheet.rowCount, 20); n++) {
      const columns = new Map<Key, number>();
      let duplicate = false;
      sheet.getRow(n).eachCell((cell, i) => {
        const value = header(cell.text);
        const key = keys.find(
          (k) => header(headers[k]) === value || HEADER_ALIASES[k].includes(value),
        );
        if (!key) return;
        if (columns.has(key)) duplicate = true;
        columns.set(key, i);
      });
      if (columns.size >= 2) matched = true;
      if (!essential.every((k) => columns.has(k))) continue;
      if (duplicate)
        throw new ApiError(400, 'Duplicate column headers.', 'EXCEL_DUPLICATE_HEADERS');
      return { sheet, columns, n };
    }
  }
  throw new ApiError(
    400,
    'Expected Action, Person, Owner, Due Date, Priority and Date Raised in rows 1-20.',
    matched ? 'EXCEL_REQUIRED_COLUMNS_MISSING' : 'EXCEL_HEADERS_NOT_FOUND',
  );
}
function date(value: unknown, system: boolean) {
  if (
    typeof value === 'string' &&
    /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value.trim()) &&
    Number(value.split('/')[1]) > 12
  )
    return '';
  if (value instanceof Date && !Number.isFinite(value.getTime())) return '';
  return excelDate(value, system);
}
export async function parse(buffer: Buffer, filename = '') {
  if (buffer.length > 5242880)
    throw new ApiError(413, 'Maximum file size is 5 MB.', 'EXCEL_FILE_TOO_LARGE');
  const book = await readAnyWorkbook(buffer, filename);
  const { sheet, columns, n } = detect(book.worksheets);
  let trackerName = '',
    trackerOwner = '',
    skippedExampleRows = 0;
  for (let i = 1; i < n; i++) {
    const row = sheet.getRow(i);
    row.eachCell((cell, col) => {
      const match = /^(tracker name|(?:tracker )?owner)(?:\s*:\s*(.*))?$/i.exec(cell.text.trim());
      if (!match || (col === row.cellCount && !match[2])) return;
      let value = match[2] ?? '';
      for (let j = col + 1; !value && j <= row.cellCount; j++) value = row.getCell(j).text.trim();
      if (isPlaceholderMetadata(value)) value = '';
      if (normalize(match[1]) === 'tracker name') trackerName = value;
      else trackerOwner = value;
    });
  }
  const rows = [];
  for (let rowNumber = n + 1; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    const invalid: Key[] = [];
    const values = new Map<Key, unknown>();
    for (const [key, col] of columns) {
      if (key === 'flag') continue;
      const v = cellValue(row.getCell(col), key);
      if (v === null) invalid.push(key);
      if (v != null && String(v).trim()) values.set(key, v);
    }
    if (!values.size && !invalid.length) continue;
    const str = (key: Key) => String(values.get(key) ?? '').trim();
    if (
      /^(example|sample)(\b|-|_|$)/i.test(str('referenceNo')) ||
      normalize(str('notes')) === 'delete this row'
    ) {
      skippedExampleRows++;
      continue;
    }
    const system = !!book.properties.date1904;
    const enumeration = (key: Key) => {
      const raw = normalize(str(key)).toUpperCase().replaceAll(' ', '_');
      if (!raw) return undefined;
      if (key === 'priority') return PRIORITY_SYNONYMS[raw] ?? raw;
      if (key === 'status') return STATUS_SYNONYMS[raw] ?? raw;
      return raw;
    };
    const input = {
      referenceNo: str('referenceNo') || undefined,
      action: str('action'),
      person: str('person'),
      businessUnit: str('businessUnit'),
      priority: enumeration('priority'),
      status: enumeration('status'),
      whyItMatters: str('whyItMatters'),
      notes: str('notes') || undefined,
      dateRaised: date(values.get('dateRaised'), system),
      dueDate: date(values.get('dueDate'), system),
    };
    rows.push({ rowNumber, invalid, input, owner: str('owner') });
    if (rows.length > 1000)
      throw new ApiError(422, 'Maximum 1000 actions.', 'EXCEL_ROW_LIMIT_EXCEEDED');
  }
  return { trackerName, trackerOwner, skippedExampleRows, rows };
}
export type Parsed = Awaited<ReturnType<typeof parse>>;
type ExportRow = {
  flag: string;
  referenceNo: string;
  action: string;
  businessUnit: string;
  person: string;
  owner: string;
  dueDate: string;
  priority: string;
  status: string;
  whyItMatters: string | null;
  dateRaised: string;
  latestUpdate: string | null;
};
export async function workbook(
  settings: { trackerName: string; trackerOwner: { name: string } | null },
  owners: string[],
  rows?: ExportRow[],
) {
  if (rows && rows.length > 1000)
    throw new ApiError(422, 'Filter to 1000 actions or fewer.', 'EXCEL_ROW_LIMIT_EXCEEDED');
  const book = new Workbook();
  const sheet = book.addWorksheet('Action Tracker', {
    views: [{ state: 'frozen', ySplit: 6, xSplit: 2 }],
  });
  sheet.columns = [16, 17, 50, 26, 26, 30, 18, 17, 23, 46, 18, 48].map((width) => ({ width }));
  sheet.mergeCells('A1:L1');
  sheet.getCell('A1').value = 'ACTION TRACKER';
  sheet.getRow(1).height = 32;
  sheet.getRow(2).values = ['Tracker name:', settings.trackerName];
  sheet.getRow(3).values = ['Owner:', settings.trackerOwner?.name ?? ''];
  for (const line of [2, 3]) sheet.mergeCells('B' + line + ':L' + line);
  sheet.mergeCells('A4:L4');
  sheet.getCell('A4').value =
    'Filter the Person column before a call. Filter Status to Waiting on them to see what is stuck elsewhere.';
  sheet.getCell('A4').font = { italic: true, color: { argb: 'FF315976' } };
  sheet.getRow(6).values = Object.values(headers);
  const fill = (argb: string) => ({
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb },
  });
  for (const n of [1, 6]) {
    sheet.getRow(n).height = n === 1 ? 32 : 24;
    sheet.getRow(n).eachCell((cell) => {
      cell.fill = fill('FF142F50');
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: n === 1 ? 16 : 11 };
      cell.alignment = { vertical: 'middle' };
    });
  }
  const last = 6 + (rows ? Math.max(1, rows.length) : 1000);
  sheet.autoFilter = 'A6:L' + last;
  const labels = (list: typeof priorities) => '"' + list.map((x) => x.label).join(',') + '"';
  const lists: Record<number, string> = { 8: labels(priorities), 9: labels(statuses) };
  if (owners.length && owners.length <= 1000) {
    const lookup = book.addWorksheet('Owners', { state: 'veryHidden' });
    owners.forEach((name) => lookup.addRow([name]));
    book.definedNames.add('Owners!$A$1:$A$' + owners.length, 'EligibleOwners');
    lists[6] = 'EligibleOwners';
  }
  const label = (list: typeof priorities, v: string) => list.find((x) => x.value === v)!.label;
  for (let i = 7; i <= last; i++) {
    const row = sheet.getRow(i),
      x = rows?.[i - 7];
    // Assign plain strings, never formula or hyperlink objects.
    if (x)
      row.values = [
        x.flag,
        x.referenceNo,
        x.action,
        x.businessUnit,
        x.person,
        x.owner,
        new Date(x.dueDate + 'T00:00:00Z'),
        label(priorities, x.priority),
        label(statuses, x.status),
        x.whyItMatters,
        new Date(x.dateRaised + 'T00:00:00Z'),
        x.latestUpdate,
      ];
    for (let j = 1; j <= 12; j++) {
      const cell = row.getCell(j);
      cell.fill = fill(x?.flag === 'OVERDUE' ? 'FFFFDAD6' : j === 1 ? 'FFE8EFF5' : 'FFFFF7D6');
      cell.alignment = { vertical: 'top', wrapText: true };
      if (j === 7 || j === 11) cell.numFmt = 'dd mmm yyyy';
      if (lists[j])
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [lists[j]],
          showErrorMessage: true,
          error: 'Select a listed value.',
        };
    }
  }
  sheet.addConditionalFormatting({
    ref: 'A7:L' + last,
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: ['AND(ISNUMBER($G7),$G7<TODAY(),$I7<>"Completed",$I7<>"Cancelled")'],
        style: { fill: fill('FFFFDAD6') },
      },
    ],
  });
  return Buffer.from(await book.xlsx.writeBuffer());
}
