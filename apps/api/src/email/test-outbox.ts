import { Injectable } from '@nestjs/common';
import type { EmailProvider, OutgoingEmail } from './email-provider';

export interface SentEmail extends OutgoingEmail {
  at: Date;
}

/** Bounded so a long Playwright run cannot grow the api's memory without end. */
const OUTBOX_LIMIT = 200;

/**
 * The email "sender" under NODE_ENV=test only (EmailModule): keeps each message in memory, where
 * api tests read it directly and Playwright through GET /dev/outbox. Nothing leaves the process.
 */
@Injectable()
export class TestOutbox implements EmailProvider {
  private readonly outbox: SentEmail[] = [];

  send(email: OutgoingEmail): Promise<void> {
    this.outbox.push({ ...email, at: new Date() });
    if (this.outbox.length > OUTBOX_LIMIT) this.outbox.splice(0, this.outbox.length - OUTBOX_LIMIT);
    return Promise.resolve();
  }

  /** Newest first; only messages to `to` when given (case-insensitive). */
  messages(to?: string): SentEmail[] {
    const wanted = to?.trim().toLowerCase();
    return this.outbox.filter((m) => !wanted || m.to.toLowerCase() === wanted).reverse();
  }

  /** The newest message to `to` (of `kind`, when given). */
  last(to: string, kind?: OutgoingEmail['kind']): SentEmail | undefined {
    return this.messages(to).find((m) => !kind || m.kind === kind);
  }
}
