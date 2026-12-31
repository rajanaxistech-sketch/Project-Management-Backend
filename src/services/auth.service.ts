import { users } from '../repositories/user.repository';
import { resets, readReset } from '../repositories/password-reset.repository';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';
import { hashPassword, verifyPassword } from '../utils/password';
import { sign, verify } from '../utils/jwt';
import { randomToken, digest } from '../utils/token';
import { invalidReset, invalidSession } from '../constants/messages';
import { RESET_MINUTES } from '../constants/app.constants';
import { sendEmail } from './email.service';
import { appConfig } from '../config/env';
import { transport } from '../config/mail';
import { publicUser } from '../utils/profile';
import { Access } from '../interfaces/access.interface';
import { deny, isSuper, menus, resolveAccess } from './access.service';
import { User } from '../entities/user.entity';
export function profile(a: Access) {
  return {
    ...publicUser(a.account),
    isSuperAdmin: a.isSuperAdmin,
    projects: a.projects,
    permissions: a.permissions,
    menus: menus(a),
  };
}
export async function login(email: string, password: string) {
  const user = await users.byEmail(email);
  if (!user?.isActive || !user.role?.isActive || !(await verifyPassword(password, user.password)))
    throw new ApiError(401, 'Invalid email or password');
  user.lastLoginAt = new Date();
  await users.login(user.id, user.lastLoginAt);
  return {
    token: sign({ sub: user.id, version: user.tokenVersion }),
    user: profile(await resolveAccess(user)),
  };
}
export async function authenticate(token: string, onVerified?: (issuedAt?: number) => void) {
  let claims;
  try {
    claims = verify(token);
  } catch {
    throw new ApiError(401, invalidSession);
  }
  const account = await users.session(claims.sub, claims.version);
  if (!account) throw new ApiError(401, invalidSession);
  onVerified?.(claims.iat);
  return account;
}
export const logout = (user: User) => users.logout(user.id);
export async function change(user: User, current: string, next: string) {
  if (isSuper(user.role)) deny();
  const updated = await resets.replace(user.id, await hashPassword(next), async (locked) => {
    if (
      locked.tokenVersion !== user.tokenVersion ||
      !(await verifyPassword(current, locked.password))
    )
      throw new ApiError(401, 'Invalid current password');
  });
  if (!updated) throw new ApiError(401, invalidSession);
}
export function requestRecovery(email: string) {
  if (!transport) throw new ApiError(503, 'Configure SMTP to enable password recovery');
  void forgot(email).catch((err) =>
    logger.error('AUTH', 'Password recovery delivery failed', { err }),
  );
}
async function forgot(email: string) {
  const user = await users.byEmail(email);
  if (!user?.isActive || !user.role?.isActive || isSuper(user.role)) return;
  const token = randomToken();
  const resetUrl = new URL('/reset-password', appConfig().FRONTEND_URL);
  resetUrl.searchParams.set('token', token);
  if (!(await resets.issue(user, digest(token), new Date(Date.now() + RESET_MINUTES * 60000))))
    return;
  await sendEmail({
    to: email,
    subject: 'Reset your password',
    template: 'forgot-password',
    context: { name: user.name, resetUrl: resetUrl.href, minutes: RESET_MINUTES },
  });
}
export async function reset(token: string, next: string) {
  const hash = digest(token);
  const request = await resets.find(hash);
  const error = new ApiError(400, invalidReset);
  if (!request || request.usedAt || request.expiresAt <= new Date()) throw error;
  const updated = await resets.replace(
    request.user.id,
    await hashPassword(next),
    async (lockedUser, m) => {
      if (isSuper(lockedUser.role)) deny();
      const locked = await readReset(m, hash);
      if (!locked || locked.usedAt || locked.expiresAt <= new Date()) throw error;
    },
  );
  if (!updated) throw error;
}
