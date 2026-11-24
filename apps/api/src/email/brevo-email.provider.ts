import { Logger } from '@nestjs/common';
import type { EmailProvider, OutgoingEmail } from './email-provider';

export const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10_000;

export interface BrevoConfig {
  apiKey: string;
  fromEmail: string;
  fromName: string;
}

/**
 * Brevo transactional email API (M5.2, EMAIL_PROVIDER=brevo). Free plan: 300 emails a day
 * (docs/SPEC.md §11). The sender must be verified in Brevo; without an own domain that is a Gmail
 * address, so messages may land in spam — the web says so on "check your email".
 */
export class BrevoEmailProvider implements EmailProvider {
  readonly name = 'brevo' as const;
  private readonly logger = new Logger('Email');

  constructor(
    private readonly config: BrevoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(email: OutgoingEmail): Promise<void> {
    const res = await this.fetchImpl(BREVO_SEND_URL, {
      method: 'POST',
      headers: {
        'api-key': this.config.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: this.config.fromEmail, name: this.config.fromName },
        to: [email.toName ? { email: email.to, name: email.toName } : { email: email.to }],
        subject: email.subject,
        htmlContent: email.html,
        textContent: email.text,
        tags: [email.kind],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      // Brevo answers { code, message }; never log the api key or the message body.
      const detail = await res.text().catch(() => '');
      this.logger.error(`Brevo ${res.status} for [${email.kind}]: ${detail.slice(0, 300)}`);
      throw new Error(`Brevo responded ${res.status}`);
    }
  }
}
