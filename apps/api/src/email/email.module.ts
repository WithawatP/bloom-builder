import { type DynamicModule, Module } from '@nestjs/common';
import { BRAND_NAME } from '@bloom-builder/shared';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { BrevoEmailProvider } from './brevo-email.provider';
import { EMAIL_SENDER } from './email-provider';
import { EmailService } from './email.service';
import { TestOutbox } from './test-outbox';
import { TestOutboxController } from './test-outbox.controller';

/**
 * Email (M5.2): Brevo in development and production. Under NODE_ENV=test the in-memory TestOutbox
 * replaces it and GET /dev/outbox exists; nothing else can choose it.
 */
@Module({})
export class EmailModule {
  static register(nodeEnv: string | undefined): DynamicModule {
    if (nodeEnv === 'test') {
      return {
        module: EmailModule,
        global: true,
        controllers: [TestOutboxController],
        providers: [TestOutbox, { provide: EMAIL_SENDER, useExisting: TestOutbox }, EmailService],
        exports: [EmailService, TestOutbox],
      };
    }
    return {
      module: EmailModule,
      global: true,
      providers: [
        {
          provide: EMAIL_SENDER,
          inject: [ConfigService],
          useFactory: (config: ConfigService<Env, true>) =>
            new BrevoEmailProvider({
              apiKey: config.get('BREVO_API_KEY', { infer: true }),
              fromEmail: config.get('EMAIL_FROM', { infer: true }),
              // The sender name is the shop name (BRAND_NAME, M5.4), not an env var.
              fromName: BRAND_NAME,
            }),
        },
        EmailService,
      ],
      exports: [EmailService],
    };
  }
}
