import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { BrevoEmailProvider } from './brevo-email.provider';
import { DevOutboxController } from './dev-outbox.controller';
import { EMAIL_PROVIDER, type EmailProvider } from './email-provider';
import { EmailService } from './email.service';
import { LogEmailProvider } from './log-email.provider';

/** Email (M5.2): EMAIL_PROVIDER=brevo (production) | log (development, tests). */
@Global()
@Module({
  controllers: [DevOutboxController],
  providers: [
    LogEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService, LogEmailProvider],
      useFactory: (config: ConfigService<Env, true>, log: LogEmailProvider): EmailProvider =>
        config.get('EMAIL_PROVIDER', { infer: true }) === 'brevo'
          ? new BrevoEmailProvider({
              apiKey: config.get('BREVO_API_KEY', { infer: true }),
              fromEmail: config.get('EMAIL_FROM', { infer: true }),
              fromName: config.get('EMAIL_FROM_NAME', { infer: true }),
            })
          : log,
    },
    EmailService,
  ],
  exports: [EmailService, EMAIL_PROVIDER, LogEmailProvider],
})
export class EmailModule {}
