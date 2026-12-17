import { Temporal } from '@js-temporal/polyfill';
import { Status, Flag } from '../constants/action-tracker';
import { localDay } from './content-calendar-date';
import { defaultTimezone } from '../constants/content-calendar';
export const today = (now = new Date(), zone = process.env.BUSINESS_TIMEZONE || defaultTimezone) =>
  localDay(now, zone).toString();
const soon = 3;
export function calculateActionFlag(
  { dueDate, status }: { dueDate: string; status: Status },
  day = today(),
) {
  const daysRemaining = Temporal.PlainDate.from(day).until(dueDate).days;
  const flag =
    status === Status.COMPLETED
      ? Flag.COMPLETED
      : status === Status.CANCELLED
        ? Flag.CANCELLED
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
export const conditions: Record<Flag, string> = {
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
