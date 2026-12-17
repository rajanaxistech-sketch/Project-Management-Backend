import { z } from 'zod';
import { Priority, Status, Flag, Source } from '../constants/action-tracker';
import { listFields, uuid } from './common.validator';
import { today } from '../utils/action-tracker-flag';
const text = (n: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^\x00]*$/);
const optional = (n: number) =>
  z
    .string()
    .trim()
    .max(n)
    .regex(/^[^\x00]*$/)
    .nullish()
    .transform((s) => s || null);
const date = z.iso.date().refine((s) => s >= '0001-01-01', 'Invalid calendar date');
const notes = text(5000);
const fields = {
  action: text(5000),
  businessUnit: optional(255),
  person: text(255),
  priority: z.enum(Priority),
  whyItMatters: optional(3000),
  dateRaised: date,
};
export const settings = z.strictObject({ trackerName: text(255).min(2), trackerOwnerId: uuid });
export const edit = z
  .strictObject(fields)
  .partial()
  .refine((x) => Object.keys(x).length > 0);
export const createSchema = (day = today(), excel = false) =>
  z
    .strictObject({
      ...fields,
      referenceNo: text(50).toUpperCase().pipe(text(50)).optional(),
      ownerId: uuid,
      dueDate: date,
      dateRaised: excel ? date : date.default(day),
      status: z.enum(Status).default(Status.NOT_STARTED),
      notes: notes.optional(),
    })
    .refine((x) => x.dateRaised <= day, {
      path: ['dateRaised'],
      message: 'Date raised cannot be in the future.',
    })
    .refine((x) => x.dueDate >= x.dateRaised, {
      path: ['dueDate'],
      message: 'Due date cannot precede date raised.',
    });
export type Input = z.infer<ReturnType<typeof createSchema>>;
const status = z.enum(Status);
export const change = z.strictObject({ status, notes: notes.optional() }),
  assign = z.strictObject({ ownerId: uuid }),
  due = z.strictObject({ dueDate: date, notes: notes.optional() }),
  update = z.strictObject({ notes });
const ids = z
  .array(uuid)
  .min(1)
  .max(100)
  .transform((x) => [...new Set(x)]);
export const remove = z.strictObject({ ids }),
  bulkStatus = remove.extend({ status }),
  bulkAssign = remove.extend({ ownerId: uuid });
export const upload = z.strictObject({
  importMode: z.enum(['ALL_OR_NOTHING', 'VALID_ONLY']).default('ALL_OR_NOTHING'),
});
export const page = z.strictObject({ page: listFields.page, limit: listFields.limit.default(10) });
export const list = page
  .extend({
    search: listFields.search,
    person: text(255).optional(),
    ownerId: uuid.optional(),
    priority: z.enum(Priority).optional(),
    status: status.optional(),
    flag: z.enum(Flag).optional(),
    businessUnit: text(255).optional(),
    assignedToMe: listFields.isActive,
    dueFrom: date.optional(),
    dueTo: date.optional(),
    raisedFrom: date.optional(),
    raisedTo: date.optional(),
    source: z.enum(Source).optional(),
    sortBy: z
      .enum([
        'referenceNo',
        'action',
        'person',
        'owner',
        'businessUnit',
        'dueDate',
        'dateRaised',
        'priority',
        'status',
        'createdAt',
        'updatedAt',
      ])
      .optional(),
    sortOrder: z.enum(['ASC', 'DESC']).default('ASC'),
  })
  .refine(
    (q) =>
      !(
        (q.dueFrom && q.dueTo && q.dueFrom > q.dueTo) ||
        (q.raisedFrom && q.raisedTo && q.raisedFrom > q.raisedTo)
      ),
    'Invalid date range',
  );
export type Query = z.infer<typeof list>;
export const codes: Record<string, string> = {
  action: 'ACTION_REQUIRED',
  person: 'PERSON_REQUIRED',
  priority: 'INVALID_ACTION_PRIORITY',
  referenceNo: 'INVALID_ACTION_REFERENCE',
  status: 'INVALID_ACTION_STATUS',
  flag: 'INVALID_ACTION_FLAG',
  trackerName: 'INVALID_TRACKER_NAME',
  trackerOwnerId: 'INVALID_TRACKER_OWNER',
  ownerId: 'OWNER_REQUIRED',
  dateRaised: 'INVALID_DATE_RAISED',
  dueDate: 'INVALID_DUE_DATE',
  notes: 'INVALID_ACTION_UPDATE',
};
export function code(field: string, message: string) {
  return message === 'Due date cannot precede date raised.'
    ? 'DUE_DATE_BEFORE_DATE_RAISED'
    : (codes[field] ?? 'INVALID_REQUEST');
}
