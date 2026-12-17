import { Temporal } from '@js-temporal/polyfill';
import { Cell, Worksheet } from 'exceljs';
import { ApiError } from './api-error';
export const headers = {
  publishDate: 'Publish date',
  publishTime: 'UK time',
  format: 'Format',
  focus: 'Focus',
  headline: 'Headline or opening line',
  businessGoal: 'Business goal',
  measureAfter7Days: 'Measure after 7 days',
  status: 'Status',
  caption: 'Caption',
  hashtags: 'Hashtags',
  link: 'Link',
};
export const fields = Object.keys(headers) as (keyof typeof headers)[];
const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const weekdays = 'mon tue wed thu fri sat sun'.split(' ');
export function excelDate(value: unknown, date1904: boolean) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    const days = Math.floor(value);
    if (days < 0 || days > 2958465 || (!date1904 && days === 60)) return '';
    return Temporal.PlainDate.from(date1904 ? '1904-01-01' : '1899-12-31')
      .add({ days: !date1904 && days > 60 ? days - 1 : days })
      .toString();
  }
  const text = normalize(String(value));
  const numeric = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (numeric)
    return numeric[3] + '-' + numeric[2].padStart(2, '0') + '-' + numeric[1].padStart(2, '0');
  const named = /^(?:([a-z]{3}) )?(\d{1,2}) ([a-z]{3}) (\d{2}|\d{4})$/.exec(text);
  if (!named) return text;
  try {
    const day = Temporal.PlainDate.from(
      {
        day: +named[2],
        month: months.indexOf(named[3]) + 1,
        year: +named[4] + (named[4].length === 2 ? 2000 : 0),
      },
      { overflow: 'reject' },
    );
    return named[1] && weekdays[day.dayOfWeek - 1] !== named[1] ? '' : day.toString();
  } catch {
    return '';
  }
}
export function excelTime(value: unknown) {
  if (value instanceof Date)
    value = (((value.getTime() % 86400000) + 86400000) % 86400000) / 86400000;
  if (typeof value === 'number') {
    const minutes = Math.round(value * 1440);
    if (value < 0 || minutes >= 1440 || Math.abs(minutes - value * 1440) > 0.0001) return '';
    return (
      String(Math.floor(minutes / 60)).padStart(2, '0') +
      ':' +
      String(minutes % 60).padStart(2, '0')
    );
  }
  const clock = /^(\d{1,2}):([0-5]\d)(?:\s*([ap]m))?$/.exec(normalize(String(value)));
  if (!clock) return '';
  let hour = +clock[1];
  if (hour > 23) return '';
  if (clock[3]) {
    if (!hour || hour > 12) return '';
    hour = (hour % 12) + (clock[3] === 'pm' ? 12 : 0);
  }
  return String(hour).padStart(2, '0') + ':' + clock[2];
}
export function detect(sheets: Worksheet[]) {
  let best = 0,
    duplicate = false;
  for (const sheet of sheets
    .filter((s) => s.state === 'visible')
    .sort(
      (a, b) => Number(b.name === 'Content Calendar') - Number(a.name === 'Content Calendar'),
    )) {
    for (let n = 1; n <= Math.min(20, sheet.rowCount); n++) {
      const map = new Map<string, number>();
      let repeated = false;
      sheet.getRow(n).eachCell((cell, i) => {
        const title = normalize(cell.text);
        const key = ['published at', 'publishedat'].includes(title)
          ? 'publishedAt'
          : fields.find((k) => normalize(headers[k]) === title);
        if (!key) return;
        if (map.has(key)) repeated = true;
        map.set(key, i);
      });
      if (map.size > best) {
        best = map.size;
        duplicate = repeated;
      }
      if (fields.every((key) => map.has(key))) {
        if (repeated)
          throw new ApiError(400, 'Duplicate column headers.', 'EXCEL_DUPLICATE_HEADERS');
        return { sheet, map, start: n + 1 };
      }
    }
  }
  throw new ApiError(
    400,
    duplicate
      ? 'Duplicate column headers.'
      : 'Expected all eleven calendar headers in the first 20 rows.',
    duplicate
      ? 'EXCEL_DUPLICATE_HEADERS'
      : best
        ? 'EXCEL_REQUIRED_COLUMNS_MISSING'
        : 'EXCEL_HEADERS_NOT_FOUND',
  );
}
export function cellValue(cell: Cell, key: string) {
  const value = cell.value;
  if (value == null) return undefined;
  if (typeof value === 'object' && !(value instanceof Date)) {
    if ('hyperlink' in value) return key === 'link' ? value.hyperlink : value.text;
    if ('richText' in value) return value.richText.map((t) => t.text).join('');
    return null;
  }
  return value;
}
