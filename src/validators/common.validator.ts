import { z } from 'zod';
export const idParams = z.strictObject({ id: z.uuid() });
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z
  .string()
  .min(12)
  .refine((v) => Buffer.byteLength(v) <= 72, 'Maximum 72 UTF-8 bytes');
