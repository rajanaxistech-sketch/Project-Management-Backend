import { z } from 'zod';
export const uuid = z.guid().toLowerCase();
export const idParams = z.strictObject({ id: uuid });
export const unique = (v: string[]) => new Set(v).size === v.length;
export const listFields = {
  page: z.coerce.number().int().positive().max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(100).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((s) => s === 'true')
    .optional(),
  sortOrder: z.enum(['ASC', 'DESC']).default('DESC'),
};
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z
  .string()
  .min(12)
  .refine((v) => Buffer.byteLength(v) <= 72, 'Maximum 72 UTF-8 bytes');
