import { Injectable, Logger } from '@nestjs/common';
import type { EmailProvider, OutgoingEmail } from './email-provider';

export interface LoggedEmail extends OutgoingEmail {
  at: Date;
}

/** Messages kept per process — enough for a test run, bounded for a long `pnpm dev`. */
const OUTBOX_LIMIT = 200;

/**
 * Development/test "sending" (EMAIL_PROVIDER=log, never production): prints the subject and the
 * link to the terminal and keeps the message in memory, where api tests read it directly and
 * Playwright through GET /dev/outbox.
 */
@Injectable()
export class LogEmailProvider implements EmailProvider {
  readonly name = 'log' as const;
  private readonly logger = new Logger('Email');
  private readonly outbox: LoggedEmail[] = [];

  send(email: OutgoingEmail): Promise<void> {
    this.outbox.push({ ...email, at: new Date() });
    if (this.outbox.length > OUTBOX_LIMIT) this.outbox.splice(0, this.outbox.length - OUTBOX_LIMIT);
    this.logger.log(`[${email.kind}] to ${email.to} — "${email.subject}"\n  ${email.link}`);
    return Promise.resolve();
  }

  /** Newest first; only messages to `to` when given (case-insensitive). */
  messages(to?: string): LoggedEmail[] {
    const wanted = to?.trim().toLowerCase();
    return this.outbox.filter((m) => !wanted || m.to.toLowerCase() === wanted).reverse();
  }

  /** The newest message to `to` (of `kind`, when given). */
  last(to: string, kind?: OutgoingEmail['kind']): LoggedEmail | undefined {
    return this.messages(to).find((m) => !kind || m.kind === kind);
  }

  clear(): void {
    this.outbox.length = 0;
  }
}
