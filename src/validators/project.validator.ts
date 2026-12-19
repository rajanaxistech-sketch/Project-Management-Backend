import { z } from 'zod';
import { ApiError } from '../utils/api-error';
import { listFields, uuid } from './common.validator';
export const normalize = (s: string) => s.trim().replace(/\s+/gu, ' ');
const projectName = z
  .string()
  .refine((s) => !/[\p{Cc}\p{Cs}]/u.test(s), 'Control characters are not allowed')
  .transform(normalize)
  .pipe(
    z
      .string()
      .max(150)
      .refine((s) => Array.from(s).length >= 2, 'Minimum two characters'),
  );
export const name = z.preprocess(
  (value) => {
    if (
      value == null ||
      (typeof value === 'object' &&
        (!('name' in value) ||
          value.name == null ||
          (typeof value.name === 'string' && !value.name.trim())))
    )
      throw new ApiError(400, 'Project name is required.', 'PROJECT_NAME_REQUIRED');
    return value;
  },
  z.strictObject({
    name: projectName,
  }),
);
export const create = z.strictObject({ companyId: uuid, name: projectName });
export const status = z.strictObject({ isActive: z.boolean() });
export const list = z.strictObject({
  ...listFields,
  companyId: uuid.optional(),
  limit: listFields.limit.default(10),
  search: z.string().max(150).transform(normalize).optional(),
  sortBy: z.enum(['name', 'isActive', 'createdAt', 'updatedAt']).default('createdAt'),
});
export type ProjectQuery = z.infer<typeof list>;
