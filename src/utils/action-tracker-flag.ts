import { Temporal } from '@js-temporal/polyfill';
import { Status, Flag } from '../constants/action-tracker';
import { localDay } from './content-calendar-date';
import { defaultTimezone } from '../constants/content-calendar';
export const today = (now = new Date(), zone = process.env.BUSINESS_TIMEZONE || defaultTimezone) =>
  localDay(now, zone).toString();
export const MAX_BACKDATED_DUE_DAYS = 14;
export const minAllowedDueDate = (dateRaised: string) =>
  Temporal.PlainDate.from(dateRaised).subtract({ days: MAX_BACKDATED_DUE_DAYS }).toString();
const soon = 3;
export function calculateActionFlag(
  { dueDate, status }: { dueDate?: string | null; status: Status },
  day = today(),
) {
  if (!dueDate || status === Status.CANCELLED)
    return {
      flag: status === Status.COMPLETED ? Flag.COMPLETED : null,
      isOverdue: false,
      daysRemaining: null,
      overdueDays: 0,
    };
  const daysRemaining = Temporal.PlainDate.from(day).until(dueDate).days;
  const flag =
    status === Status.COMPLETED
      ? Flag.COMPLETED
      : daysRemaining < 0
        ? Flag.OVERDUE
        : daysRemaining === 0
          ? Flag.DUE_TODAY
          : daysRemaining <= soon
            ? Flag.DUE_SOON
            : Flag.ON_TRACK;
  const isOverdue = flag === Flag.OVERDUE;
  return { flag, isOverdue, overdueDays: isOverdue ? -daysRemaining : 0, daysRemaining };
}
export const open = "a.status NOT IN ('COMPLETED','CANCELLED')";
export const conditions: Record<Flag | 'CANCELLED', string> = {
  OVERDUE: open + ' AND a.dueDate < :today',
  DUE_TODAY: open + ' AND a.dueDate = :today',
  DUE_SOON: open + ' AND a.dueDate > :today AND a.dueDate <= :soon',
  ON_TRACK: open + ' AND a.dueDate > :soon',
  COMPLETED: "a.status='COMPLETED'",
  CANCELLED: "a.status='CANCELLED'",
};
export const boundaries = (day: string) => ({
  today: day,
  soon: Temporal.PlainDate.from(day).add({ days: soon }).toString(),
});
