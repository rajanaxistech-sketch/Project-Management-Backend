import { z } from 'zod';
import {
  defaultTimezone,
  formats,
  statuses,
  platforms,
  sources,
} from '../constants/content-calendar';
import { listFields, uuid } from './common.validator';
import { schedule } from '../utils/content-calendar-date';
const date = z.iso.date().refine((d) => d >= '0001-01-01', 'Invalid date');
const timezone = z
  .string()
  .max(100)
  .refine((v) => {
    if (!/^[a-z_]+(?:\/[a-z0-9_+-]+)*$/i.test(v)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, 'Invalid IANA timezone');
const when = {
  publishDate: date,
  publishTime: z.iso.time({ precision: -1 }),
  timezone: timezone.default(defaultTimezone),
};
const scheduled = (
  v: { publishDate: string; publishTime: string; timezone: string },
  ctx: z.RefinementCtx,
) => {
  try {
    return schedule(v.publishDate, v.publishTime, v.timezone);
  } catch {
    ctx.addIssue({
      code: 'custom',
      path: ['publishTime'],
      message: 'Invalid or nonexistent local time',
    });
    return z.NEVER;
  }
};

const text = (n: number) =>
  z
    .string()
    .max(n)
    .refine((s) => !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(s), 'Unsupported control character');
const asset = z
  .string()
  .trim()
  .max(2048)
  .regex(/^https?:\/\/[^/\s\\?#@]+(?:[/?#][^\s\\]*)?$/i)
  .refine((s) => {
    try {
      const u = new URL(s);
      return !!u.hostname && !u.username && !u.password && !/[\x00-\x1f]/.test(s);
    } catch {
      return false;
    }
  }, 'Invalid asset URL')
  .nullish();
function canonical<T extends { link?: string | null; driveLocation?: string | null }>(
  { driveLocation, ...rest }: T,
  ctx: z.RefinementCtx,
) {
  if (driveLocation !== undefined && rest.link !== undefined && driveLocation !== rest.link)
    ctx.addIssue({
      code: 'custom',
      path: ['conflictingLinks'],
      message: 'Drive Location and Link must match',
    });
  return { ...rest, ...(driveLocation !== undefined ? { link: driveLocation } : {}) };
}
const metadata = {
  format: z.enum(formats),
  focus: text(255)
    .transform((s) => s.trim())
    .pipe(z.string().min(1)),
  headline: text(1000).refine((s) => !!s.trim(), 'Headline required'),
  businessGoal: text(2000).nullish(),
  measureAfter7Days: text(1000).nullish(),
  caption: text(10000).nullish(),
  hashtags: text(5000).nullish(),
  link: asset,
  driveLocation: asset,
};
const publication = {
  status: z.enum(statuses),
  publishedAt: z.iso
    .datetime({ offset: true })
    .transform((v) => new Date(v))
    .refine((v) => v.getTime() <= Date.now(), 'Publication cannot be in the future')
    .optional(),
};
function validPublication(v: { status: string; publishedAt?: Date }) {
  return !v.publishedAt || v.status === 'PUBLISHED';
}
export const create = z
  .strictObject({
    ...when,
    ...metadata,
    ...publication,
    status: publication.status.default('PLANNED'),
    platform: z.enum(platforms).default('INSTAGRAM'),
  })
  .refine(validPublication, {
    path: ['publishedAt'],
    message: 'Only published content accepts publishedAt',
  })
  .transform(canonical)
  .transform((v, ctx) => ({ ...v, scheduledAt: scheduled(v, ctx) }));
export const edit = z
  .strictObject(metadata)
  .partial()
  .refine((v) => Object.keys(v).length > 0)
  .transform(canonical);
export const move = z.strictObject({ ...when, timezone: timezone.optional() });
export const change = z.strictObject(publication).refine(validPublication);
const ids = z
  .array(uuid)
  .min(1)
  .max(100)
  .transform((a) => [...new Set(a)]);
export const bulk = z.strictObject({ ids, ...publication }).refine(validPublication);
export const remove = z.strictObject({ ids });
export const upload = z.strictObject({
  timezone: when.timezone,
  platform: z.enum(platforms).default('INSTAGRAM'),
  confirmScheduledPublication: z.enum(['true', 'false']).default('false'),
  importMode: z.enum(['ALL_OR_NOTHING', 'VALID_ONLY']).default('ALL_OR_NOTHING'),
});
export const list = z
  .strictObject({
    page: listFields.page,
    limit: listFields.limit.default(10),
    search: listFields.search,
    format: z.enum(formats).optional(),
    status: z.enum(statuses).optional(),
    platform: z.enum(platforms).optional(),
    source: z.enum(sources).optional(),
    isOverdue: listFields.isActive,
    fromDate: date.optional(),
    toDate: date.optional(),
    sortBy: z
      .enum([
        'publishDate',
        'publishTime',
        'scheduledAt',
        'createdAt',
        'updatedAt',
        'status',
        'format',
        'focus',
        'headline',
      ])
      .default('publishDate'),
    sortOrder: z.enum(['ASC', 'DESC']).default('ASC'),
  })
  .refine((v) => !v.fromDate || !v.toDate || v.fromDate <= v.toDate, {
    path: ['toDate'],
    message: 'Invalid date range',
  });
export type Query = z.infer<typeof list>;
export type Input = z.infer<typeof create>;
export const codes: Record<string, string> = {
  publishDate: 'INVALID_PUBLISH_DATE',
  publishTime: 'INVALID_PUBLISH_TIME',
  timezone: 'INVALID_TIMEZONE',
  format: 'INVALID_CONTENT_FORMAT',
  platform: 'INVALID_CONTENT_PLATFORM',
  status: 'INVALID_CONTENT_STATUS',
  link: 'INVALID_DRIVE_LOCATION',
  driveLocation: 'INVALID_DRIVE_LOCATION',
  conflictingLinks: 'CONFLICTING_DRIVE_LOCATION_FIELDS',
  confirmReplacement: 'CONTENT_CALENDAR_CONFIRMATION_REQUIRED',
  previewToken: 'CONTENT_CALENDAR_PREVIEW_REQUIRED',
  headline: 'HEADLINE_REQUIRED',
  focus: 'FOCUS_REQUIRED',
  fromDate: 'INVALID_DATE_RANGE',
  toDate: 'INVALID_DATE_RANGE',
};

export const reupload = upload.extend({
  importMode: z.literal('ALL_OR_NOTHING').default('ALL_OR_NOTHING'),
});
export const confirm = reupload.extend({
  confirmReplacement: z.literal('true'),
  previewToken: z.string().min(1).max(256),
});
export const history = z
  .strictObject({
    page: listFields.page,
    limit: listFields.limit.default(10),
    fromDate: date.optional(),
    toDate: date.optional(),
    performedBy: uuid.optional(),
    status: z.enum(['SUCCESS', 'FAILED']).optional(),
  })
  .refine((q) => !q.fromDate || !q.toDate || q.fromDate <= q.toDate);
