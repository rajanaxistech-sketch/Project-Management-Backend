import { randomBytes, createHash } from 'node:crypto';
export const randomToken = () => randomBytes(32).toString('hex');
export const digest = (token: string) => createHash('sha256').update(token).digest('hex');
