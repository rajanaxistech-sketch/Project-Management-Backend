import nodemailer from 'nodemailer';
import { mailConfig, settings } from './env';
const smtp = mailConfig();
export const sender = smtp
  ? {
      name: settings.MAIL_FROM_NAME || settings.APP_NAME || 'Project Management',
      address: smtp.EMAIL_FROM,
    }
  : undefined;
export const transport = smtp
  ? nodemailer.createTransport({
      host: smtp.SMTP_HOST,
      port: smtp.SMTP_PORT,
      secure: smtp.SMTP_SECURE ?? smtp.SMTP_PORT === 465,
      requireTLS: !(smtp.SMTP_SECURE ?? smtp.SMTP_PORT === 465),
      connectionTimeout: 10000,
      socketTimeout: 20000,
      auth: { user: smtp.SMTP_USER, pass: smtp.SMTP_PASSWORD },
      disableFileAccess: true,
      disableUrlAccess: true,
    })
  : null;
