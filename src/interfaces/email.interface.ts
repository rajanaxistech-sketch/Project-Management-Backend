export interface Email {
  to: string;
  subject: string;
  template:
    | 'welcome'
    | 'forgot-password'
    | 'project-invitation'
    | import('../services/notification.service').Template;
  text?: string;
  context: Record<string, string | number>;
  attachments?: { filename: string; content: Buffer }[];
}
