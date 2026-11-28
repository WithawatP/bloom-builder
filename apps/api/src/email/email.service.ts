import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, type Locale } from '@bloom-builder/shared';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';
import { type Env, webOrigins } from '../config/env';
import { EMAIL_SENDER, type EmailKind, type EmailProvider } from './email-provider';
import { renderEmail, type TemplateData } from './templates';

/** The web page each kind of link opens (under /<locale>). */
const LINK_PATHS: Record<EmailKind, string> = {
  verify_email: '/verify-email',
  reset_password: '/reset-password',
  admin_invite: '/invite',
};

export interface SendLinkEmail {
  kind: EmailKind;
  to: string;
  locale: Locale;
  token: string;
  /** Which web origin the link points at (see `linkOrigin`). */
  origin: string;
  name?: string;
  inviterName?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    @Inject(EMAIL_SENDER) private readonly provider: EmailProvider,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * The web origin for links: the request's Origin when it is one of WEB_ORIGIN (so `pnpm dev:lan`
   * on a phone gets a link that opens on the phone), else the first WEB_ORIGIN.
   */
  linkOrigin(req: Request | undefined): string {
    const allowed = webOrigins(this.config.get('WEB_ORIGIN', { infer: true }));
    const origin = req?.get('origin')?.replace(/\/+$/, '');
    return origin && allowed.includes(origin) ? origin : (allowed[0] ?? 'http://localhost:3000');
  }

  /** Renders and sends one link email. 502 EMAIL_DELIVERY_FAILED when the provider fails. */
  async sendLink(input: SendLinkEmail): Promise<void> {
    const link = `${input.origin}/${input.locale}${LINK_PATHS[input.kind]}?token=${encodeURIComponent(input.token)}`;
    const data: TemplateData = {
      link,
      origin: input.origin,
      name: input.name,
      inviterName: input.inviterName,
    };
    const rendered = renderEmail(input.kind, input.locale, data);
    try {
      await this.provider.send({
        kind: input.kind,
        locale: input.locale,
        to: input.to,
        toName: input.name || undefined,
        link,
        ...rendered,
      });
    } catch (err) {
      this.logger.error(
        `Could not send [${input.kind}]: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new ApiException(
        HttpStatus.BAD_GATEWAY,
        ErrorCode.EMAIL_DELIVERY_FAILED,
        'The email could not be sent; try again in a moment',
      );
    }
  }
}
