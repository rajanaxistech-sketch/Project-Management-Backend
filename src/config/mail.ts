import nodemailer, { type TransportOptions } from 'nodemailer';
import { mailConfig, settings } from './env';
import { logger } from '../utils/logger';
const smtp = mailConfig();
export const sender = smtp
  ? {
      name: settings.MAIL_FROM_NAME || settings.APP_NAME || 'Project Management',
      address: smtp.EMAIL_FROM,
    }
  : undefined;
const smtpLogger = smtp?.SMTP_DEBUG
  ? {
      level: () => {},
      trace: (...args: unknown[]) => logger.info('SMTP_DEBUG', args.map(String).join(' ')),
      debug: (...args: unknown[]) => logger.info('SMTP_DEBUG', args.map(String).join(' ')),
      info: (...args: unknown[]) => logger.info('SMTP_DEBUG', args.map(String).join(' ')),
      warn: (...args: unknown[]) => logger.warn('SMTP_DEBUG', args.map(String).join(' ')),
      error: (...args: unknown[]) => logger.error('SMTP_DEBUG', args.map(String).join(' ')),
      fatal: (...args: unknown[]) => logger.fatal('SMTP_DEBUG', args.map(String).join(' ')),
    }
  : undefined;
export const transport = smtp
  ? nodemailer.createTransport({
      host: smtp.SMTP_HOST,
      port: smtp.SMTP_PORT,
      secure: smtp.SMTP_SECURE ?? smtp.SMTP_PORT === 465,
      requireTLS: !(smtp.SMTP_SECURE ?? smtp.SMTP_PORT === 465),
      family: smtp.SMTP_IP_FAMILY === '6' ? 6 : 4,
      connectionTimeout: 10000,
      socketTimeout: 20000,
      auth: { user: smtp.SMTP_USER, pass: smtp.SMTP_PASSWORD },
      logger: smtpLogger,
      debug: Boolean(smtp.SMTP_DEBUG),
      disableFileAccess: true,
      disableUrlAccess: true,
    } as TransportOptions)
  : null;
