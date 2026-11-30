import { Injectable, Logger } from '@nestjs/common';

/**
 * Overdue reservations are given back lazily (M7): Vercel Hobby has no per-minute cron, so every
 * stock read first releases `pending_payment` orders past their `reservationExpiresAt`. The release
 * lives in OrdersModule (ReservationsService), which registers it here at startup — StockModule
 * cannot depend on orders (OrdersModule already depends on stock).
 */
@Injectable()
export class ReservationReleaseGate {
  private readonly logger = new Logger('ReservationRelease');
  private release: (() => Promise<unknown>) | undefined;

  register(release: () => Promise<unknown>): void {
    this.release = release;
  }

  /** Never fails the read: a release that cannot run now is retried by the next read or the cron. */
  async beforeStockRead(): Promise<void> {
    if (!this.release) return;
    try {
      await this.release();
    } catch (err) {
      this.logger.warn(
        `release before a stock read failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
