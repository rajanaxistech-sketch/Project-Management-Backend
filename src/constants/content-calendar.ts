export const formats = ['STATIC', 'REEL', 'CAROUSEL'] as const;
export const statuses = [
  'CHECK_BRIEF',
  'PLANNED',
  'IN_PROGRESS',
  'READY',
  'PUBLISHED',
  'CANCELLED',
] as const;
export const platforms = ['INSTAGRAM'] as const;
export const sources = ['MANUAL', 'EXCEL'] as const;
export const defaultTimezone = 'Europe/London';
export const menu = 'project.content_calendar.';
export const label = (value: string) =>
  value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: label(value) }));
export const dropdowns = {
  formats: options(formats),
  statuses: options(statuses),
  platforms: options(platforms),
  defaultTimezone,
};
