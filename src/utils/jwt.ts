import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { appConfig } from '../config/env';
import { Session } from '../interfaces/auth.interface';
import { z } from 'zod';
const config = appConfig();
export function sign(session: Session) {
  return jwt.sign(session, config.JWT_SECRET, {
    jwtid: randomUUID(),
    algorithm: 'HS256',
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}
export function verify(token: string) {
  return z
    .object({
      sub: z.guid(),
      version: z.number().int(),
      exp: z.number(),
      iat: z.number().optional(),
    })
    .parse(jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }));
}
