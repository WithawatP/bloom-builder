import { Controller, Get, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { TestOutbox } from './test-outbox';

/**
 * GET /dev/outbox?to=<email> — the emails "sent" in this process, newest first. Playwright reads
 * confirmation / reset / invitation links here. Registered only under NODE_ENV=test (EmailModule).
 */
@ApiExcludeController()
@Controller('dev/outbox')
export class TestOutboxController {
  constructor(private readonly outbox: TestOutbox) {}

  @Get()
  list(@Query('to') to?: string) {
    return this.outbox.messages(typeof to === 'string' ? to : undefined).map((m) => ({
      kind: m.kind,
      locale: m.locale,
      to: m.to,
      subject: m.subject,
      link: m.link,
      html: m.html,
      text: m.text,
      at: m.at.toISOString(),
    }));
  }
}
