import { z } from 'zod';
import { Priority, Status, Flag, Source, reviews, visibility } from '../constants/action-tracker';
import { listFields, uuid } from './common.validator';
import { minAllowedDueDate, today } from '../utils/action-tracker-flag';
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
import { categoryFilters, validFilters } from './task-category.validator';
const fields = {
  taskCategoryId: uuid.nullish(),
  action: text(5000),
  priority: z.enum(Priority).nullish(),
  dueDate: date.nullish(),
  whyItMatters: optional(3000),
  driveLink: text(2048)
    .regex(/^https?:\/\//i)
    .pipe(z.url({ protocol: /^https?$/ }))
    .nullish(),
};
const estimatedHours = z
  .number()
  .nonnegative()
  .max(99999999.99)
  .refine((n) => /^\d+(\.\d{1,2})?$/.test(String(n)), 'Use at most two decimal places.');
const estimatedMinutes = z.number().int().nonnegative().max(99999999 * 60);
const assignment = {
  assignedTo: uuid,
  estimatedHours: estimatedHours.positive().optional(),
  estimatedMinutes: estimatedMinutes.positive().optional(),
  dueDate: date,
  priority: z.enum(Priority),
};
const reason = text(2000);
const status = z.enum(Status);
export const settings = z.strictObject({ trackerName: text(255).min(2), trackerOwnerId: uuid });
const baseEdit = z
  .strictObject(fields)
  .partial()
  .refine((x) => Object.keys(x).length > 0);
export const edit = z
  .strictObject({
    ...fields,
    assignedTo: uuid.optional(),
    estimatedHours: estimatedHours.optional(),
    estimatedMinutes: estimatedMinutes.optional(),
  })
  .partial()
  .refine((x) => Object.keys(x).length > 0);
export const createSchema = z.strictObject({
  ...fields,
  assignedTo: uuid.optional(),
  estimatedHours: estimatedHours.optional(),
  estimatedMinutes: estimatedMinutes.optional(),
});
export const excelSchema = (day = today()) =>
  createSchema
    .extend({
      person: optional(255),
      businessUnit: optional(255),
      referenceNo: text(50).toUpperCase().pipe(text(50)).optional(),
      notes: notes.optional(),
      dateRaised: date.refine((d) => d <= day, 'Date raised cannot be in the future.').default(day),
      status: status.default(Status.NOT_STARTED),
    })
    .superRefine((x, ctx) => {
      const issue = (field: string, message: string) =>
        ctx.addIssue({ code: 'custom', message, path: [field] });
      if (x.assignedTo) {
        if (!x.estimatedHours)
          issue('estimatedHours', 'Estimated hours are mandatory for assigned actions.');
        if (!x.priority) issue('priority', 'Priority required.');
        if (!x.dueDate) issue('dueDate', 'Due date required.');
      } else if (![Status.NOT_STARTED, Status.CANCELLED].includes(x.status))
        issue('status', 'Assign an employee before starting work.');
      if (x.dueDate && x.dueDate < minAllowedDueDate(x.dateRaised))
        issue('dueDate', 'Due date cannot be more than 14 days before date raised.');
    });
export type Input = z.infer<ReturnType<typeof excelSchema>>;
export const update = z.strictObject({ notes, visibility: z.enum(visibility).default('INTERNAL') });
export const change = update.extend({ status, notes: notes.optional() });
const assignItem = z
  .strictObject({
    ...assignment,
    taskCategoryId: uuid.nullish(),
    notes: notes.optional(),
  })
  .refine(
    (x) => x.estimatedMinutes !== undefined || x.estimatedHours !== undefined,
    { message: 'Estimated hours are required.', path: ['estimatedMinutes'] },
  );
export const assign = assignItem;
export const due = z.strictObject({ dueDate: date, reason: reason.optional() });
export const estimation = z
  .strictObject({
    estimatedHours: estimatedHours.optional(),
    estimatedMinutes: estimatedMinutes.optional(),
    reason: reason.optional(),
  })
  .refine(
    (x) => x.estimatedMinutes !== undefined || x.estimatedHours !== undefined,
    { message: 'Estimated hours are required.', path: ['estimatedMinutes'] },
  );
export const reopen = z.strictObject({ status: status.default(Status.IN_PROGRESS), reason });
export const request = z.strictObject({ requestReason: reason, proposedChanges: baseEdit });
export const approve = z
  .strictObject(assignment)
  .partial()
  .extend({ reviewRemarks: reason.optional(), reopen: z.boolean().optional() });
export const reject = z.strictObject({ reviewRemarks: reason });
const ids = z
  .array(uuid)
  .min(1)
  .max(100)
  .refine((x) => new Set(x).size === x.length);
export const remove = z.strictObject({ ids }),
  bulkStatus = remove.extend({ status }),
  bulkAssign = z.strictObject({
    assignments: z
      .array(
        z
          .strictObject({
            ...assignment,
            actionId: uuid,
            taskCategoryId: uuid.nullish(),
            notes: notes.optional(),
          })
          .refine(
            (x) => x.estimatedMinutes !== undefined || x.estimatedHours !== undefined,
            { message: 'Estimated hours are required.', path: ['estimatedMinutes'] },
          ),
      )
      .min(1)
      .max(100)
      .refine((x) => new Set(x.map((a) => a.actionId)).size === x.length),
  });
export const upload = z.strictObject({
  importMode: z.enum(['ALL_OR_NOTHING', 'VALID_ONLY']).default('ALL_OR_NOTHING'),
});
export const page = z.strictObject({ page: listFields.page, limit: listFields.limit.default(10) });
export const requests = page.extend({
  status: z.enum(reviews).optional(),
  actionId: uuid.optional(),
  requestedBy: uuid.optional(),
});
export const list = page
  .extend({
    ...categoryFilters,
    search: listFields.search,
    assignedTo: uuid.optional(),
    createdBy: uuid.optional(),
    isAssigned: listFields.isActive,
    createdByMe: listFields.isActive,
    hasPendingRetask: listFields.isActive,
    priority: z.enum(Priority).optional(),
    status: status.optional(),
    flag: z.enum(Flag).optional(),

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
        'dueDate',
        'dateRaised',
        'priority',
        'status',
        'createdAt',
        'updatedAt',
      ])
      .optional(),
    sortOrder: z.enum(['ASC', 'DESC']).default('DESC'),
  })
  .refine(
    (q) =>
      !(
        (q.dueFrom && q.dueTo && q.dueFrom > q.dueTo) ||
        (q.raisedFrom && q.raisedTo && q.raisedFrom > q.raisedTo)
      ),
    'Invalid date range',
  )
  .refine(validFilters, 'Conflicting category filters');
export type Query = z.infer<typeof list>;
export const codes: Record<string, string> = {
  taskCategoryId: 'TASK_CATEGORY_INVALID',
  action: 'ACTION_REQUIRED',
  estimatedHours: 'INVALID_ESTIMATED_HOURS',
  estimatedMinutes: 'INVALID_ESTIMATED_HOURS',
  assignedTo: 'INVALID_ASSIGNEE',
  visibility: 'INVALID_UPDATE_VISIBILITY',
  requestReason: 'RETASK_REASON_REQUIRED',
  reviewRemarks: 'RETASK_REJECTION_REASON_REQUIRED',
  proposedChanges: 'RETASK_NO_CHANGES',
  priority: 'INVALID_ACTION_PRIORITY',
  referenceNo: 'INVALID_ACTION_REFERENCE',
  status: 'INVALID_ACTION_STATUS',
  flag: 'INVALID_ACTION_FLAG',
  trackerName: 'INVALID_TRACKER_NAME',
  trackerOwnerId: 'INVALID_TRACKER_OWNER',
  driveLink: 'INVALID_DRIVE_LINK',
  dateRaised: 'INVALID_DATE_RAISED',
  dueDate: 'INVALID_DUE_DATE',
  notes: 'INVALID_ACTION_UPDATE',
};
export function code(field: string, message: string) {
  return message === 'Due date cannot precede date raised.' ||
    message === 'Due date cannot be more than 14 days before date raised.'
    ? 'DUE_DATE_BEFORE_DATE_RAISED'
    : (codes[field] ?? 'INVALID_REQUEST');
}
