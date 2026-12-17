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
const fullMonths = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const weekdays = 'mon tue wed thu fri sat sun'.split(' ');
export function excelDate(value: unknown, date1904: boolean) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    const days = Math.floor(value);
    if (days < 0 || days > 2958465 || (!date1904 && days === 60)) return '';
    return Temporal.PlainDate.from(date1904 ? '1904-01-01' : '1899-12-31')
      .add({ days: !date1904 && days > 60 ? days - 1 : days })
      .toString();
  }
  const text = normalize(String(value));
  if (!text) return '';
  const isoSlash = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text);
  if (isoSlash)
    return isoSlash[1] + '-' + isoSlash[2].padStart(2, '0') + '-' + isoSlash[3].padStart(2, '0');
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (numeric) {
    const first = +numeric[1];
    const second = +numeric[2];
    const [day, month] =
      second > 12 && first <= 12 ? [numeric[2], numeric[1]] : [numeric[1], numeric[2]];
    return numeric[3] + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
  }
  const dayFirst =
    /^(?:([a-z]{3})[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+),?\s+(\d{2}|\d{4})$/.exec(
      text,
    );
  const monthFirst =
    !dayFirst &&
    /^(?:([a-z]{3})[a-z]*,?\s+)?([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/.exec(
      text,
    );
  const named = dayFirst || monthFirst;
  if (!named) return text;
  const weekdayStr = named[1];
  const dayStr = dayFirst ? named[2] : named[3];
  const monthStr = dayFirst ? named[3] : named[2];
  const yearStr = named[4];
  const monthIdx =
    months.indexOf(monthStr) !== -1 ? months.indexOf(monthStr) : fullMonths.indexOf(monthStr);
  if (monthIdx === -1) return text;
  try {
    const day = Temporal.PlainDate.from(
      {
        day: +dayStr,
        month: monthIdx + 1,
        year: +yearStr + (yearStr.length === 2 ? 2000 : 0),
      },
      { overflow: 'reject' },
    );
    return weekdayStr && weekdays[day.dayOfWeek - 1] !== weekdayStr ? '' : day.toString();
  } catch {
    return '';
  }
}
export function excelTime(value: unknown) {
  if (value instanceof Date) {
    const hours = String(value.getUTCHours()).padStart(2, '0');
    const mins = String(value.getUTCMinutes()).padStart(2, '0');
    return `${hours}:${mins}`;
  }
  if (typeof value === 'number') {
    if (value < 0 || value >= 1) return '';
    const minutes = Math.round(value * 1440);
    if (minutes < 0 || minutes >= 1440) return '';
    return (
      String(Math.floor(minutes / 60)).padStart(2, '0') +
      ':' +
      String(minutes % 60).padStart(2, '0')
    );
  }
  const cleaned = normalize(String(value)).replace(/\s+(?:uk|gmt|bst|utc)$/i, '');
  const clock = /^(\d{1,2})[:.](\d{2})(?::([0-5]\d))?(?:\s*([ap]m))?$/.exec(cleaned);
  if (!clock) return '';
  let hour = +clock[1];
  const minute = +clock[2];
  if (hour > 23 || minute > 59) return '';
  if (clock[4]) {
    if (!hour || hour > 12) return '';
    hour = (hour % 12) + (clock[4] === 'pm' ? 12 : 0);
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
