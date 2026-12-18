import { z } from 'zod';
import { uuid, listFields } from './common.validator';
import { normalize, list as projectList } from './project.validator';
const clean = z.string().refine((s) => !/[\p{Cs}\u0000]/u.test(s));
const display = clean.transform(normalize).pipe(z.string().min(1).max(150));

export function validatePasswordCategoryLink(value: string) {
  if (/[\p{Cc}\p{Cs}]/u.test(value)) return false;
  const link = value.trim();
  if (
    link.length > 2048 ||
    !/^https:\/\/[^/?#]+/i.test(link) ||
    /[\s\\]|%(?![a-f0-9]{2})/i.test(link)
  )
    return false;
  try {
    const url = new URL(link);
    if (
      url.username ||
      url.password ||
      link.split(/[/?#]/)[2].includes('@') ||
      url.hostname.length > 253 ||
      (!url.hostname.startsWith('[') &&
        url.hostname
          .split('.')
          .some((label) => !/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/i.test(label)))
    )
      return false;
    // Inspect nested redirects and fragments without rewriting the stored URL.
    let decoded = link;
    for (let i = 0; i < 4; i++) {
      const next = decoded.replace(/(?:%[0-9a-f]{2})+/gi, (part) => decodeURIComponent(part));
      if (next === decoded) break;
      decoded = next;
    }
    if (/[\p{Cc}\p{Cs}]|%[0-9a-f]{2}|eyJ[\w-]+\.[\w-]+\.[\w-]+/iu.test(decoded)) return false;
    if (
      /https?:\/\/[^/?#]*@|\bbearer[ +]+\S+|\/(token|password|session|secret)\/[^/?#]+/i.test(
        decoded,
      )
    )
      return false;
    for (const part of decoded.split(/[?&#;]/).slice(1)) {
      const key = part.split('=')[0].replace(/[^a-z0-9]/gi, '');
      if (
        /password|passwd|pwd|token|secret|session|credential|username|userpass|apikey|signature|authorization|bearer|^(auth|key|sig|sid|code|otp|pass|jwt|ticket|samlresponse|assertion|accesskey|authcode|authorizationcode|samlrequest|loginhint|accesskeyid|clientsecret)$/i.test(
          key,
        )
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}
const categoryName = z
  .string()
  .refine((s) => !/[\p{Cc}\p{Cs}]/u.test(s))
  .transform(normalize)
  .pipe(
    z
      .string()
      .max(150)
      .refine((s) => Array.from(s).length >= 2),
  );
export const category = z.strictObject({
  name: categoryName,
  link: z
    .string()
    .refine(validatePasswordCategoryLink)
    .transform((s) => s.trim()),
});
export const categoryEdit = category.partial().refine((o) => Object.keys(o).length > 0);
export const categoryList = projectList.extend({
  isInUse: listFields.isActive,
  requiresLinkSetup: listFields.isActive,
});
export type CategoryQuery = z.infer<typeof categoryList>;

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
        'CATEGORY_CREATED',
        'CATEGORY_DELETED',
        'CATEGORY_RENAMED',
        'CATEGORY_LINK_CHANGED',
        'CATEGORY_ACTIVATED',
        'CATEGORY_DEACTIVATED',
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
