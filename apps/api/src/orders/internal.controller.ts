import { Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { ErrorCode } from '@bloom-builder/shared';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';
import { notFound } from '../common/errors';
import { secretsMatch } from '../common/secrets';
import type { Env } from '../config/env';
import { type ExpiryRunSummary, OrderExpiryService } from './order-expiry.service';

/**
 * Jobs for an external scheduler (M7): Vercel Hobby has no per-minute cron, so cron-job.org calls
 * POST /internal/expire-reservations every 5 minutes with `Authorization: Bearer <CRON_SECRET>`.
 * Stock reads already release overdue orders lazily; this catches up when nobody is shopping and
 * cancels payments left open. Without CRON_SECRET the route does not exist (404).
 */
@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(
    private readonly expiry: OrderExpiryService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post('expire-reservations')
  @HttpCode(HttpStatus.OK)
  expireReservations(@Req() req: Request): Promise<ExpiryRunSummary> {
    const secret = this.config.get('CRON_SECRET', { infer: true });
    if (!secret) throw notFound('Route');
    const given = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
    if (!given || !secretsMatch(given, secret)) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.AUTH_UNAUTHORIZED,
        'A valid cron secret is required',
      );
    }
    return this.expiry.run();
  }
}
