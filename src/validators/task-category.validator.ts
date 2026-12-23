import { z } from 'zod';
import { listFields, uuid } from './common.validator';
export const displayName = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
export const categoryKey = (value: string) => displayName(value).toLowerCase();
export const name = z
  .string()
  .regex(/^[^\p{Cc}\p{Cs}]*$/u, 'Unsupported character')
  .transform(displayName)
  .pipe(z.string().min(1).max(100));
export const category = z.strictObject({ name });
export const status = z.strictObject({ isActive: z.boolean() });
export const dropdown = z.strictObject({ search: listFields.search });
export const list = z.strictObject({
  ...listFields,
  limit: listFields.limit.default(20),
  sortBy: z.enum(['name', 'createdAt', 'updatedAt', 'isActive']).default('name'),
  sortOrder: z.enum(['ASC', 'DESC']).default('ASC'),
});
export const categoryFilters = {
  taskCategoryId: uuid.optional(),
  uncategorized: listFields.isActive,
};
export const validFilters = (q: { taskCategoryId?: string; uncategorized?: boolean }) =>
  !(q.taskCategoryId && q.uncategorized);
