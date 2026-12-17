import { Temporal } from '@js-temporal/polyfill';
import { createHash } from 'node:crypto';
export const headlineHash = (s: string) =>
  createHash('sha256').update(s.trim().replace(/\s+/gu, ' ').toLowerCase()).digest('hex');
export function schedule(date: string, time: string, zone: string) {
  const local = Temporal.PlainDateTime.from(date + 'T' + time);
  const zoned = local.toZonedDateTime(zone, { disambiguation: 'earlier' });
  if (!local.equals(zoned.toPlainDateTime())) throw Error('Nonexistent local time');
  return new Date(zoned.epochMilliseconds);
}
export function localDay(instant: Date, zone: string) {
  return Temporal.Instant.fromEpochMilliseconds(instant.getTime())
    .toZonedDateTimeISO(zone)
    .toPlainDate();
}
export function review(publishedAt: Date | null, zone: string, now: Date) {
  const day = publishedAt && localDay(publishedAt, zone).add({ days: 7 });
  return {
    reviewDate: day?.toString() ?? null,
    isReviewDue: !!day && Temporal.PlainDate.compare(localDay(now, zone), day) >= 0,
  };
}
