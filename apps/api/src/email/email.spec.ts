import { BRAND_EMAIL_LOGO, BRAND_NAME, themeColors } from '@bloom-builder/shared';
import { BREVO_SEND_URL, BrevoEmailProvider } from './brevo-email.provider';
import { EMAIL_KINDS } from './email-provider';
import { EmailModule } from './email.module';
import { TestOutbox } from './test-outbox';
import { TestOutboxController } from './test-outbox.controller';
import { escapeHtml, renderEmail } from './templates';

describe('email templates', () => {
  const link = 'http://localhost:3000/th/verify-email?token=abc&x=1';
  const origin = 'http://localhost:3000';

  it('render every kind in th and en, with the link in html and text', () => {
    for (const kind of EMAIL_KINDS) {
      for (const locale of ['th', 'en'] as const) {
        const email = renderEmail(kind, locale, {
          link,
          origin,
          name: 'Malee',
          inviterName: 'Owner',
        });
        expect(email.subject).toContain(BRAND_NAME);
        expect(email.html).toContain(`lang="${locale}"`);
        expect(email.html).toContain('token=abc&amp;x=1');
        expect(email.text).toContain(link);
        // Theme tokens only (DESIGN.md §2).
        expect(email.html).toContain(themeColors.ink);
        expect(email.html).toContain(themeColors.background);
        // The PNG logo from the web origin; its alt text keeps the shop name when images are off.
        expect(email.html).toContain(
          `<img src="${origin}${BRAND_EMAIL_LOGO.path}" width="${BRAND_EMAIL_LOGO.width}" height="${BRAND_EMAIL_LOGO.height}" alt="${BRAND_NAME}"`,
        );
      }
    }
    expect(renderEmail('verify_email', 'th', { link, origin, name: 'มาลี' }).text).toContain(
      'สวัสดีคุณมาลี',
    );
  });

  it('loads the logo from the origin without a doubled slash', () => {
    const email = renderEmail('verify_email', 'en', { link, origin: 'https://shop.example/' });
    expect(email.html).toContain(`src="https://shop.example${BRAND_EMAIL_LOGO.path}"`);
  });

  it('escapes names so a name cannot inject markup', () => {
    const email = renderEmail('admin_invite', 'en', {
      link,
      origin,
      inviterName: '<script>alert(1)</script>',
    });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(escapeHtml(`a"b'c&`)).toBe('a&quot;b&#39;c&amp;');
  });
});

describe('BrevoEmailProvider', () => {
  const message = {
    kind: 'verify_email' as const,
    locale: 'th' as const,
    to: 'malee@example.com',
    toName: 'Malee',
    subject: 'S',
    html: '<p>h</p>',
    text: 't',
    link: 'http://x',
  };

  it('posts the message to the transactional API with the key in a header', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = ((url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(new Response('{"messageId":"1"}', { status: 201 }));
    }) as unknown as typeof fetch;
    const provider = new BrevoEmailProvider(
      { apiKey: 'xkeysib-test', fromEmail: 'shop@gmail.com', fromName: BRAND_NAME },
      fetchImpl,
    );
    await provider.send(message);
    expect(calls[0]?.url).toBe(BREVO_SEND_URL);
    expect((calls[0]?.init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test');
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      sender: { email: 'shop@gmail.com', name: BRAND_NAME },
      to: [{ email: 'malee@example.com', name: 'Malee' }],
      subject: 'S',
      htmlContent: '<p>h</p>',
      textContent: 't',
      tags: ['verify_email'],
    });
  });

  it('throws when Brevo refuses (EmailService turns it into 502)', async () => {
    const fetchImpl = (() =>
      Promise.resolve(
        new Response('{"code":"unauthorized"}', { status: 401 }),
      )) as unknown as typeof fetch;
    const provider = new BrevoEmailProvider(
      { apiKey: 'bad', fromEmail: 'shop@gmail.com', fromName: BRAND_NAME },
      fetchImpl,
    );
    await expect(provider.send(message)).rejects.toThrow('401');
  });
});

describe('EmailModule', () => {
  it('gives the in-memory outbox and GET /dev/outbox to tests only', () => {
    const test = EmailModule.register('test');
    expect(test.controllers).toEqual([TestOutboxController]);
    expect(test.providers).toContain(TestOutbox);
    for (const nodeEnv of ['development', 'production', undefined]) {
      const real = EmailModule.register(nodeEnv);
      expect(real.controllers ?? []).toEqual([]);
      expect(real.providers).not.toContain(TestOutbox);
    }
  });
});
