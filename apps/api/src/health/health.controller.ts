import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@bloom-builder/shared';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** 200 `HealthResponse` when MongoDB answers, otherwise 503 `DB_UNAVAILABLE`. */
  @Get()
  check(): Promise<HealthResponse> {
    return this.health.check();
  }
}
