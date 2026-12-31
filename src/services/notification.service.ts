import { ActionTrackerItem, ActionRetaskRequest } from '../entities/action-tracker.entity';
import { Approval } from '../entities/work.entity';
import { source } from '../database/data-source';
import { EmailLog } from '../entities/access-grant.entity';
import { User } from '../entities/user.entity';
import { APP_ENV, appConfig, settings, otpConfig } from '../config/env';
import { renderEmail, sendEmail } from './email.service';
import { resolveAccess } from './access.service';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';
import { z } from 'zod';
export const templates = z.enum([
  'password-reveal-otp',
  'action-assigned',
  'action-reassigned',
  'action-completed',
  'approval-requested',
  'approval-approved',
  'approval-rejected',
  'retask-requested',
  'retask-approved',
  'retask-rejected',
]);
export type Template = z.infer<typeof templates>;
export const mask = (email: string) => email[0] + '***' + email.slice(email.lastIndexOf('@'));
const otp = 'password-reveal-otp';
export function preview(template: Template, code = '[sample]') {
  const appName = settings.APP_NAME || 'Project Management';
  const url = z
    .url({ protocol: /^https?$/ })
    .parse(settings.APP_WEB_URL || appConfig().FRONTEND_URL);
  const seconds = otpConfig.PASSWORD_OTP_EXPIRY_SECONDS;
  const subject =
    template === otp
      ? 'Password reveal verification code'
      : template.replaceAll('-', ' ').replace(/^./, (s) => s.toUpperCase());
  const context = { appName, url, seconds, code };
  return {
    template,
    context,
    subject,
    text:
      appName +
      ' - ' +
      subject +
      (template === otp
        ? ' ' + code + ' (expires in ' + seconds + ' seconds). Do not share it.'
        : ' ' + url),
    html: renderEmail(template, context),
  };
}
function enabled(key: Template) {
  const flag = key.startsWith('approval')
    ? 'APPROVAL_NOTIFICATIONS'
    : key.startsWith('retask')
      ? 'RETASK_NOTIFICATIONS'
      : key === 'action-completed'
        ? 'ACTION_COMPLETION'
        : 'ACTION_ASSIGNMENT';
  return (
    settings.EMAIL_NOTIFICATIONS_ENABLED === 'true' &&
    settings['EMAIL_' + flag + '_ENABLED'] === 'true'
  );
}
async function deliver(log: EmailLog, email: string, code?: string) {
  const m = source.manager;
  try {
    const result = await sendEmail({
      ...preview(templates.parse(log.templateKey), code),
      to: email,
    });
    if (!result || result.rejected?.length) throw Error();
    await m.update(EmailLog, log.id, { status: 'SENT', sentAt: new Date() });
  } catch (err) {
    logger.error('SMTP', 'Email delivery failed', {
      logId: log.id,
      template: log.templateKey,
      code: code ? 'OTP_DELIVERY_FAILED' : 'EMAIL_DELIVERY_FAILED',
      err,
    });
    await m.update(EmailLog, log.id, { status: 'FAILED' });
    throw new ApiError(
      503,
      'Email delivery failed',
      code ? 'OTP_DELIVERY_FAILED' : 'EMAIL_DELIVERY_FAILED',
    );
  }
}
export async function sendPasswordRevealOtp(user: User, eventReference: string, code: string) {
  const log = await source.manager.save(EmailLog, {
    templateKey: otp,
    recipientUserId: user.id,
    maskedRecipient: mask(user.email),
    eventReference,
  });
  await deliver(log, user.email, code);
}
export async function testEmail(user: User, key: Template) {
  if (APP_ENV !== 'local' || user.email !== settings.EMAIL_TEST_RECIPIENT || key === otp)
    throw new ApiError(403, 'Test delivery restricted');
  if (
    !(await sendEmail({ ...preview(key), to: user.email }).catch((err) => {
      logger.error('SMTP', 'Test email delivery failed', { template: key, userId: user.id, err });
      return null;
    }))
  )
    throw new ApiError(503, 'Test delivery unavailable');
}
async function business(
  key: Template,
  recipientUserId: string,
  projectId: string,
  eventReference: string,
  retry?: EmailLog,
) {
  if (key === otp || !enabled(key)) throw new ApiError(409, 'Notification disabled');
  const m = source.manager,
    user = await m.findOne(User, {
      where: { id: recipientUserId, isActive: true },
      relations: { role: true },
    });
  if (!user || !user.role.isActive) throw new ApiError(409, 'Recipient unavailable');
  const a = await resolveAccess(user);
  const module = key.startsWith('approval') ? 'approvals' : 'action_tracker';
  if (
    !a.projects.some((p) => p.id === projectId) ||
    !a.permissions.includes('project.' + module + '.view') ||
    (key.endsWith('requested') && !a.isSuperAdmin)
  )
    throw new ApiError(403, 'Recipient access revoked');
  const resource = eventReference.slice(0, 36);
  if (key.startsWith('action-')) {
    const action = await m.findOneBy(ActionTrackerItem, {
      id: resource,
      projectId,
      ownerId: user.id,
    });
    if (!action || (key === 'action-completed' && action.status !== 'COMPLETED'))
      throw new ApiError(409, 'Action no longer eligible');
  } else {
    const entry = key.startsWith('retask')
      ? await m.findOneBy(ActionRetaskRequest, { id: resource, item: { projectId } })
      : await m.findOneBy(Approval, { id: resource, projectId });
    const expected = key.endsWith('requested')
      ? 'PENDING'
      : key.endsWith('approved')
        ? 'APPROVED'
        : 'REJECTED';
    if (
      !entry ||
      entry.status !== expected ||
      (expected !== 'PENDING' && entry.requestedBy !== user.id)
    )
      throw new ApiError(409, 'Approval no longer eligible');
  }
  if (retry) {
    const result = await m.update(
      EmailLog,
      { id: retry.id, status: 'FAILED', attempts: retry.attempts },
      { status: 'PENDING', attempts: retry.attempts + 1 },
    );
    if (!result.affected) throw new ApiError(409, 'Already retried');
  }
  if (!retry && (await m.existsBy(EmailLog, { recipientUserId, templateKey: key, eventReference })))
    return;
  const log =
    retry ??
    (await m.save(EmailLog, {
      recipientUserId,
      projectId,
      eventReference,
      templateKey: key,
      maskedRecipient: mask(user.email),
    }));
  await deliver(log, user.email);
}
export async function retryEmail(id: string) {
  const log = await source.manager.findOneBy(EmailLog, { id, status: 'FAILED' });
  if (!log?.projectId || log.attempts >= 3) throw new ApiError(409, 'Retry unavailable');
  await business(
    templates.parse(log.templateKey),
    log.recipientUserId,
    log.projectId,
    log.eventReference,
    log,
  );
}
export async function notify(key: Template, projectId: string, event: string, userId?: string) {
  if (!enabled(key)) return;
  try {
    const recipients = userId
      ? [{ id: userId }]
      : await source.manager.find(User, {
          where: { role: { systemKey: 'super_admin' }, isActive: true },
          select: { id: true },
        });
    for (const u of recipients)
      await business(key, u.id, projectId, event).catch((err) =>
        logger.error('NOTIFICATION', 'Notification delivery unavailable', {
          template: key,
          projectId,
          recipientUserId: u.id,
          event,
          err,
        }),
      );
  } catch (err) {
    logger.error('NOTIFICATION', 'Business notification unavailable', {
      template: key,
      projectId,
      event,
      err,
    });
  }
}
