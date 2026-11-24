import type { Locale } from '@bloom-builder/shared';

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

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
  /** The link the email is about (also inside html/text); tests read it from TestOutbox. */
  link: string;
}

/**
 * Sends one email (M5.2): Brevo, or TestOutbox under NODE_ENV=test (EmailModule). Throws when the
 * message could not be handed over; EmailService turns that into 502.
 */
export interface EmailProvider {
  send(email: OutgoingEmail): Promise<void>;
}
