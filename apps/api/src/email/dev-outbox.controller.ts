import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Env } from '../config/env';
import { notFound } from '../common/errors';
import { EMAIL_PROVIDER, type EmailProvider } from './email-provider';
import { LogEmailProvider } from './log-email.provider';

/**
 * GET /dev/outbox?to=<email> — the emails the log provider "sent", newest first (M5.2). Playwright
 * reads confirmation / reset / invitation links here. 404 in production or with Brevo.
 */
@ApiExcludeController()
@Controller('dev/outbox')
export class DevOutboxController {
  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  list(@Query('to') to?: string) {
    if (
      this.config.get('NODE_ENV', { infer: true }) === 'production' ||
      !(this.provider instanceof LogEmailProvider)
    ) {
      throw notFound('Outbox');
    }
    return this.provider.messages(typeof to === 'string' ? to : undefined).map((m) => ({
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
