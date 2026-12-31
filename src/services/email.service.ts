import { settings } from '../config/env';
import Handlebars from 'handlebars';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sender, transport } from '../config/mail';
import { Email } from '../interfaces/email.interface';
import { getSetting } from '../repositories/setting.repository';
import { logger } from '../utils/logger';
const engine = Handlebars.create();
const load = (name: string) =>
  readFileSync(join(__dirname, '../templates/email', name + '.hbs'), 'utf8');
for (const part of ['header', 'footer']) engine.registerPartial(part, load('partials/' + part));
const layout = engine.compile(load('layouts/main'));
export function renderEmail(template: Email['template'], context: Email['context']) {
  return layout({
    ...context,
    year: new Date().getFullYear(),
    body: engine.compile(load(template))(context),
  });
}
export async function sendEmail(mail: Email) {
  if (!transport) {
    logger.warn('SMTP', 'Email skipped because SMTP transport is disabled', {
      template: mail.template,
      subject: mail.subject,
    });
    return;
  }
  const appName =
    settings.APP_NAME ??
    mail.context.appName?.toString() ??
    (await getSetting('APP_NAME')) ??
    'Project Management System';
  const html = renderEmail(mail.template, { ...mail.context, appName });
  return transport.sendMail({
    text: mail.text,
    from: sender,
    to: mail.to,
    subject: mail.subject,
    html,
    attachments: mail.attachments,
  });
}
