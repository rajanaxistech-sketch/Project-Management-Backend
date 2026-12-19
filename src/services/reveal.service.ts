import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { IsNull, MoreThan } from 'typeorm';
import { otpConfig as config, otpSecret } from '../config/env';
import { source } from '../database/data-source';
import { PasswordChallenge as Challenge } from '../entities/access-grant.entity';
import { PasswordAudit } from '../entities/password.entity';
import { Access, Policy } from '../interfaces/access.interface';
import { write } from './project-access.service';
import { requireGrant } from './project-password.service';
import { credential } from '../repositories/password.repository';
import { decryptCredential } from './password-encryption.service';
import { sendPasswordRevealOtp, mask } from './notification.service';
import { ApiError } from '../utils/api-error';
const invalid = (code = 'OTP_INVALID', status = 400) =>
  new ApiError(status, 'Verification unavailable or invalid.', code);
export async function reveal(
  a: Access,
  policy: Policy,
  projectId: string,
  passwordId: string,
  session: string,
  input: { challengeId?: string; otp?: string },
) {
  const secret = otpSecret();
  if (!secret) throw invalid('OTP_DELIVERY_FAILED', 503);
  const mac = (...parts: string[]) =>
    createHmac('sha256', secret).update(JSON.stringify(parts)).digest('hex');
  const result = await write(a, policy, projectId, async (m, current) => {
    const user = current.account,
      userId = user.id,
      grant = await requireGrant(m, current, passwordId);
    const p = await credential(m, projectId, passwordId, input.otp ? 'reveal' : 'write');
    if (!p.isActive) throw invalid('PASSWORD_INACTIVE', 409);
    const binding = mac(userId, user.email, session, projectId, passwordId, grant.id);
    const now = new Date(),
      scope = { userId, passwordId, projectId };
    const prior = await m
      .createQueryBuilder(Challenge, 'ch')
      .addSelect(['ch.binding', 'ch.digest'])
      .where(scope)
      .orderBy('ch.createdAt', 'DESC')
      .take(1)
      .setLock('pessimistic_write')
      .getOne();
    const max = config.PASSWORD_OTP_MAX_ATTEMPTS;
    if (input.challengeId) {
      if (
        !prior ||
        input.challengeId !== prior.id ||
        binding !== prior.binding ||
        prior.invalidatedAt ||
        !prior.delivered
      )
        throw invalid();
      if (prior.usedAt) throw invalid('OTP_ALREADY_USED', 409);
      if (prior.expiresAt <= now) throw invalid('OTP_EXPIRED');
      if (prior.attempts >= max) throw invalid('OTP_ATTEMPTS_EXCEEDED', 429);
      if (input.otp) {
        if (
          !timingSafeEqual(
            Buffer.from(prior.digest),
            Buffer.from(mac(binding, prior.id, input.otp)),
          )
        ) {
          await m.increment(Challenge, { id: prior.id }, 'attempts', 1);
          return {
            error: prior.attempts + 1 >= max ? invalid('OTP_ATTEMPTS_EXCEEDED', 429) : invalid(),
          };
        }
        await m.update(Challenge, prior.id, { usedAt: now });
        const password = decryptCredential(p);
        await m.insert(PasswordAudit, {
          projectId,
          passwordId,
          createdBy: userId,
          action: 'PASSWORD_REVEALED',
          changedFields: [],
        });
        return { value: { id: p.id, password } };
      }
    }
    const createdAt = MoreThan(new Date(+now - 300000)),
      limit = config.PASSWORD_OTP_WINDOW_LIMIT;
    if (
      (await m.countBy(Challenge, { userId, createdAt })) >= limit ||
      (await m.countBy(Challenge, { passwordId, createdAt })) >= limit
    )
      throw invalid('OTP_RATE_LIMITED', 429);
    if (prior && !prior.usedAt && !prior.invalidatedAt && prior.resendAt > now)
      throw invalid('OTP_RESEND_COOLDOWN', 429);
    const attempts = prior && !prior.usedAt && prior.expiresAt > now ? prior.attempts : 0;
    if (attempts >= max) throw invalid('OTP_ATTEMPTS_EXCEEDED', 429);
    await m.update(
      Challenge,
      { ...scope, usedAt: IsNull(), invalidatedAt: IsNull() },
      { invalidatedAt: now },
    );
    const size = config.PASSWORD_OTP_LENGTH,
      id = randomUUID(),
      code = String(randomInt(10 ** size)).padStart(size, '0');
    const expiresIn = config.PASSWORD_OTP_EXPIRY_SECONDS,
      resendAfter = config.PASSWORD_OTP_RESEND_SECONDS;
    await m.insert(Challenge, {
      ...scope,
      id,
      grantId: grant.id,
      binding,
      digest: mac(binding, id, code),
      attempts,
      expiresAt: new Date(+now + expiresIn * 1000),
      resendAt: new Date(+now + resendAfter * 1000),
    });
    return { send: { user, id, code, expiresIn, resendAfter } };
  });
  if (result.error) throw result.error;
  if (result.value) return result.value;
  const { user, id, code, expiresIn, resendAfter } = result.send!;
  try {
    await sendPasswordRevealOtp(user, id, code);
    await source.manager.update(Challenge, id, { delivered: true });
  } catch {
    await source.manager.update(Challenge, id, { invalidatedAt: new Date() });
    throw invalid('OTP_DELIVERY_FAILED', 503);
  }
  return { challengeId: id, maskedEmail: mask(user.email), expiresIn, resendAfter };
}
