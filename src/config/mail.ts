import nodemailer from 'nodemailer';
import { mailConfig } from './env';
const smtp = mailConfig();
export const sender = smtp?.EMAIL_FROM;
export const transport = smtp
  ? nodemailer.createTransport({
      host: smtp.SMTP_HOST,
      port: smtp.SMTP_PORT,
      secure: smtp.SMTP_PORT === 465,
      requireTLS: smtp.SMTP_PORT !== 465,
      auth: { user: smtp.SMTP_USER, pass: smtp.SMTP_PASSWORD },
      disableFileAccess: true,
      disableUrlAccess: true,
    })
  : null;
