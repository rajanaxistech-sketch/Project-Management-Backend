import { z } from 'zod';
import { uuid, listFields } from './common.validator';
import { normalize } from './project.validator';
const clean = z.string().refine((s) => !/[\p{Cs}\u0000]/u.test(s));
const display = clean.transform(normalize).pipe(z.string().min(1).max(150));
export const category = z.strictObject({ name: display.refine((s) => Array.from(s).length >= 2) });
export const dropdown = z.strictObject({ search: display.optional() });
export const project = z.strictObject({ projectId: uuid });
export const item = project.extend({ id: uuid });
const recipient = z.union([
  z.strictObject({ userId: uuid }),
  z.strictObject({ externalName: display }),
]);
const recipients = z
  .array(recipient)
  .max(100)
  .superRefine((rows, ctx) => {
    const names = rows.map((r) =>
      'userId' in r ? 'u' + r.userId : 'e' + r.externalName.toLowerCase(),
    );
    if (new Set(names).size !== names.length)
      ctx.addIssue({ code: 'custom', message: 'DUPLICATE_RECIPIENT' });
  });
const secret = z
  .string()
  .min(1)
  .refine((s) => Array.from(s).length <= 1024 && !/\p{Cs}/u.test(s));
const factor = z.enum(['ENABLED', 'DISABLED', 'UNKNOWN']);
const accessAs = clean.transform((s) => s.trim()).pipe(z.string().min(1).max(100));
const fields = z.strictObject({
  categoryId: uuid,
  username: clean.transform((s) => s.trim()).pipe(z.string().min(1).max(255)),
  accessAs: accessAs.nullable().optional(),
  comments: clean.pipe(z.string().max(2000)).nullable().optional(),
  twoFactorStatus: factor.optional(),
  accessGivenTo: recipients.optional(),
  forwardedTo: recipients.optional(),
});
export const create = fields.extend({ password: secret });
export const edit = fields.partial().refine((o) => Object.keys(o).length > 0);
export const verify = z.strictObject({
  currentPassword: z
    .string()
    .min(1)
    .refine((s) => Buffer.byteLength(s) <= 72),
});
export const replace = verify.extend({ newPassword: secret });
const paging = {
  page: listFields.page,
  limit: listFields.limit.default(10),
  sortOrder: listFields.sortOrder,
};
export const list = z.strictObject({
  ...listFields,
  ...paging,
  search: z.string().trim().max(255).optional(),
  categoryId: uuid.optional(),
  twoFactorStatus: factor.optional(),
  accessAs: accessAs.optional(),
  sortBy: z
    .enum([
      'createdAt',
      'updatedAt',
      'username',
      'category',
      'accessAs',
      'isActive',
      'twoFactorStatus',
      'passwordUpdatedAt',
    ])
    .default('createdAt'),
});
const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
export const audit = z
  .strictObject({
    ...paging,
    action: z
      .enum([
        'PASSWORD_CREATED',
        'PASSWORD_METADATA_UPDATED',
        'PASSWORD_CHANGED',
        'PASSWORD_REVEALED',
        'PASSWORD_REVEAL_DENIED',
        'PASSWORD_DEACTIVATED',
        'PASSWORD_ACTIVATED',
        'PASSWORD_DELETED',
        'PASSWORD_RECIPIENTS_UPDATED',
        'PASSWORD_CATEGORY_CHANGED',
      ])
      .optional(),
    performedBy: uuid.optional(),
    passwordId: uuid.optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to);
export const history = z.strictObject(paging);
export type Metadata = z.infer<typeof edit>;
export type Create = z.infer<typeof create>;
export type Query = z.infer<typeof list>;
export type AuditQuery = z.infer<typeof audit>;
