export interface Email {
  to: string;
  subject: string;
  template: 'welcome' | 'forgot-password' | 'project-invitation';
  context: Record<string, string | number>;
  attachments?: { filename: string; content: Buffer }[];
}
