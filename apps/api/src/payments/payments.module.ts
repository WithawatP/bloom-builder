import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { MockPaymentProvider } from './mock-payment.provider';
import { PAYMENT_PROVIDER } from './payment-provider';
import { StripePaymentProvider } from './stripe-payment.provider';

/** Provides PAYMENT_PROVIDER: Stripe or the mock, chosen by the PAYMENT_PROVIDER variable. */
@Module({
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('PAYMENT_PROVIDER', { infer: true }) === 'stripe'
          ? new StripePaymentProvider(config)
          : new MockPaymentProvider(),
    },
  ],
  exports: [PAYMENT_PROVIDER],
})
export class PaymentsModule {}
