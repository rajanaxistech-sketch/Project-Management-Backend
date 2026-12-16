import { z } from 'zod';
import { listFields, unique } from './common.validator';
export const create = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
});
export const edit = create
  .partial()
  .refine((x) => Object.keys(x).length > 0, 'Provide a field to update');
export const list = z.strictObject({
  ...listFields,
  sortBy: z.enum(['name', 'createdAt', 'updatedAt', 'userCount']).default('createdAt'),
});
export const permissions = z.strictObject({
  permissionKeys: z.array(z.string().min(1).max(180)).refine(unique, 'Duplicate permission'),
});
export type RoleQuery = z.infer<typeof list>;
