import { z } from 'zod';
import { email, password, uuid, listFields, unique } from './common.validator';
const name = z.string().trim().min(1).max(100);
export const status = z.strictObject({ isActive: z.boolean() });
export const company = z.strictObject({ companyId: uuid });
export const role = z.strictObject({ roleId: uuid, companyId: uuid.optional() });
export const projects = z.strictObject({
  projectIds: z.array(uuid).max(1000).refine(unique, 'Duplicate project'),
});
export const reset = z.strictObject({ newPassword: password });
export const create = z.strictObject({
  name,
  email,
  roleId: uuid,
  password,
  companyId: uuid.optional(),
});
export const edit = create
  .omit({ password: true })
  .partial()
  .refine((x) => Object.keys(x).length > 0, 'Provide a field to update');
const details = z.strictObject({
  firstName: name,
  lastName: name.nullable().optional(),
  mobileNumber: z
    .string()
    .regex(/^\+[1-9][0-9]{7,14}$/)
    .nullable()
    .optional(),
});
export const profile = details
  .partial()
  .refine((x) => Object.keys(x).length > 0, 'Provide a field to update');
export const newAccount = details.extend({
  email,
  companyId: uuid.optional(),
  password,
  roleId: uuid,
  projectIds: projects.shape.projectIds.optional(),
});
export const update = details
  .extend({ email, companyId: uuid })
  .partial()
  .refine((x) => Object.keys(x).length > 0, 'Provide a field to update');
export const list = z.strictObject({
  ...listFields,
  companyId: uuid.optional(),
  roleId: uuid.optional(),
  projectId: uuid.optional(),
  sortBy: z.enum(['name', 'email', 'createdAt', 'updatedAt']).default('createdAt'),
});
export const legacyList = list.extend({ role: name.optional() });
export type UserQuery = z.infer<typeof legacyList>;
export type NewUser = z.infer<typeof newAccount> | z.infer<typeof create>;
export type UserEdit = Partial<
  z.infer<typeof newAccount> &
    z.infer<typeof create> &
    z.infer<typeof status> &
    z.infer<typeof reset>
>;
