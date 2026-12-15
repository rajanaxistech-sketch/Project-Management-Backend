import { z } from 'zod';
import { email, password } from './common.validator';
import { RoleName } from '../enums/role.enum';
const profile = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email,
  roleId: z.uuid(),
});
export const create = profile.extend({ password });
export const edit = profile
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide a field to update');
export const status = z.strictObject({ isActive: z.boolean() });
export const list = z.strictObject({
  page: z.coerce.number().int().positive().max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  role: z.enum(RoleName).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((s) => s === 'true')
    .optional(),
  sortBy: z.enum(['name', 'email', 'createdAt', 'updatedAt']).default('createdAt'),
  sortOrder: z.enum(['ASC', 'DESC']).default('DESC'),
});
export type UserQuery = z.infer<typeof list>;
export type NewUser = z.infer<typeof create>;
export type UserEdit = z.infer<typeof edit> & { isActive?: boolean };
