import { z } from 'zod';
import { email, password } from './common.validator';
const current = z
  .string()
  .min(1)
  .refine((v) => Buffer.byteLength(v) <= 72);
export const login = z.strictObject({ email, password: current });
export const change = z.strictObject({ currentPassword: current, newPassword: password });
export const forgot = z.strictObject({ email });
export const reset = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  newPassword: password,
});
