import type { Locale } from '@bloom-builder/shared';

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export const EMAIL_KINDS = ['verify_email', 'reset_password', 'admin_invite'] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export interface OutgoingEmail {
  kind: EmailKind;
  locale: Locale;
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  /** The link the email is about (also inside html/text); the log provider prints it. */
  link: string;
}

/**
 * Sends one email (M5.2). `brevo` in production, `log` in development and tests (EMAIL_PROVIDER).
 * Throws when the message could not be handed over; EmailService turns that into 502.
 */
export interface EmailProvider {
  readonly name: 'log' | 'brevo';
  send(email: OutgoingEmail): Promise<void>;
}
