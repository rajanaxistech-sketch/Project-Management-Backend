export enum Priority {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}
export enum Status {
  NOT_STARTED = 'NOT_STARTED',
  IN_PROGRESS = 'IN_PROGRESS',
  WAITING_ON_THEM = 'WAITING_ON_THEM',
  WAITING_ON_US = 'WAITING_ON_US',
  ON_HOLD = 'ON_HOLD',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}
export enum Flag {
  OVERDUE = 'OVERDUE',
  DUE_TODAY = 'DUE_TODAY',
  DUE_SOON = 'DUE_SOON',
  ON_TRACK = 'ON_TRACK',
  COMPLETED = 'COMPLETED',
}
export const reviews = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export const visibility = ['INTERNAL', 'CLIENT_VISIBLE'] as const;
export enum Source {
  MANUAL = 'MANUAL',
  EXCEL = 'EXCEL',
}
export const options = (values: Record<string, string>) =>
  Object.values(values).map((value) => ({
    value,
    label: value
      .toLowerCase()
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (x) => x.toUpperCase())
      .replace(' On ', ' on '),
  }));
export const priorities = options(Priority),
  statuses = options(Status),
  flags = options(Flag);
export const normalize = (s: string) => s.trim().replace(/\s+/gu, ' ').toLowerCase();
