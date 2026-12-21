export const formats = ['STATIC', 'REEL', 'CAROUSEL'] as const;
export const primaryStatuses = [
  'PLANNED',
  'CHECK_BRIEF',
  'IN_DESIGN',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHED',
] as const;
export const statuses = [...primaryStatuses, 'IN_PROGRESS', 'READY', 'CANCELLED'] as const;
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
  statuses: options(primaryStatuses),
  platforms: options(platforms),
  defaultTimezone,
};
