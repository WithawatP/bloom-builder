// Email templates (M5.2): HTML + plain text in the recipient's language (th/en). Plain, readable on
// a phone: the logo (a PNG from the web app, alt text = the shop name), one cream card, a heading,
// one paragraph, one ink pill button, the link written out for clients that block buttons, and a
// short note. Colours come from the theme tokens (DESIGN.md §2)
// via @bloom-builder/shared; email clients ignore web fonts, so the stack falls back to the system
// Thai/Latin faces.
import {
  ADMIN_INVITE_TTL_DAYS,
  BRAND_EMAIL_LOGO,
  BRAND_NAME as BRAND,
  EMAIL_VERIFY_TTL_HOURS,
  type Locale,
  PASSWORD_RESET_TTL_MINUTES,
  themeColors as c,
} from '@bloom-builder/shared';
import type { EmailKind } from './email-provider';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface Copy {
  subject: string;
  preheader: string;
  heading: string;
  greeting: string;
  body: string;
  button: string;
  note: string;
}

export interface TemplateData {
  /** Recipient's name; empty for an invitation (no account yet). */
  name?: string;
  /** Inviter's name (admin_invite). */
  inviterName?: string;
  link: string;
  /** Web origin (one of WEB_ORIGIN) the logo image is loaded from. */
  origin: string;
}

const COMMON = {
  th: {
    fallback: 'ถ้ากดปุ่มไม่ได้ คัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์',
    footer: `อีเมลนี้ส่งอัตโนมัติจาก ${BRAND} ร้านช่อดอกไม้ที่คุณจัดเองได้ · โปรดอย่าตอบกลับ`,
    hello: (name: string) => (name ? `สวัสดีคุณ${name}` : 'สวัสดีค่ะ'),
  },
  en: {
    fallback: 'If the button does not work, copy this link into your browser',
    footer: `Sent automatically by ${BRAND}, the build-your-own bouquet shop · Please do not reply`,
    hello: (name: string) => (name ? `Hi ${name},` : 'Hello,'),
  },
} as const;

function copyFor(kind: EmailKind, locale: Locale, data: TemplateData): Copy {
  const hello = COMMON[locale].hello(data.name ?? '');
  const inviter = data.inviterName ?? BRAND;
  if (locale === 'th') {
    switch (kind) {
      case 'verify_email':
        return {
          subject: `ยืนยันอีเมลของคุณ · ${BRAND}`,
          preheader: 'กดยืนยันอีเมลแล้วเริ่มจัดช่อได้เลย',
          heading: 'ยืนยันอีเมลของคุณ',
          greeting: hello,
          body: `ขอบคุณที่สมัครสมาชิก ${BRAND} กดปุ่มด้านล่างเพื่อยืนยันอีเมล แล้วเราจะพาคุณกลับไปจัดช่อต่อ`,
          button: 'ยืนยันอีเมล',
          note: `ลิงก์นี้ใช้ได้ครั้งเดียวภายใน ${EMAIL_VERIFY_TTL_HOURS} ชั่วโมง ถ้าคุณไม่ได้สมัครสมาชิก ไม่ต้องทำอะไร`,
        };
      case 'reset_password':
        return {
          subject: `ตั้งรหัสผ่านใหม่ · ${BRAND}`,
          preheader: 'ลิงก์ตั้งรหัสผ่านใหม่ของคุณ',
          heading: 'ตั้งรหัสผ่านใหม่',
          greeting: hello,
          body: 'มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีนี้ กดปุ่มด้านล่างเพื่อตั้งรหัสผ่านใหม่ ทุกเครื่องที่เข้าสู่ระบบไว้จะออกจากระบบ',
          button: 'ตั้งรหัสผ่านใหม่',
          note: `ลิงก์นี้ใช้ได้ครั้งเดียวภายใน ${PASSWORD_RESET_TTL_MINUTES / 60} ชั่วโมง ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้`,
        };
      case 'admin_invite':
        return {
          subject: `${inviter} เชิญคุณดูแลร้าน ${BRAND}`,
          preheader: 'คำเชิญเป็นผู้ดูแลระบบหลังร้าน',
          heading: 'คำเชิญเป็นผู้ดูแลร้าน',
          greeting: hello,
          body: `${inviter} เชิญคุณช่วยดูแลระบบหลังร้านของ ${BRAND} (คำสั่งซื้อ สต็อกดอกไม้ และลูกค้า) กดปุ่มด้านล่างเพื่อรับคำเชิญ`,
          button: 'รับคำเชิญ',
          note: `คำเชิญนี้ใช้ได้ครั้งเดียวภายใน ${ADMIN_INVITE_TTL_DAYS} วัน ถ้าคุณไม่รู้จักผู้เชิญ ไม่ต้องทำอะไร`,
        };
    }
  }
  switch (kind) {
    case 'verify_email':
      return {
        subject: `Confirm your email · ${BRAND}`,
        preheader: 'Confirm your email and start arranging',
        heading: 'Confirm your email',
        greeting: hello,
        body: `Thanks for signing up to ${BRAND}. Press the button below to confirm your email and we will take you back to your bouquet.`,
        button: 'Confirm email',
        note: `This link works once, within ${EMAIL_VERIFY_TTL_HOURS} hours. If you did not sign up, you can ignore this email.`,
      };
    case 'reset_password':
      return {
        subject: `Reset your password · ${BRAND}`,
        preheader: 'Your password reset link',
        heading: 'Reset your password',
        greeting: hello,
        body: 'Someone asked to reset the password of this account. Press the button below to choose a new one; every signed-in device will be signed out.',
        button: 'Choose a new password',
        note: `This link works once, within ${PASSWORD_RESET_TTL_MINUTES / 60} hour. If you did not ask for it, ignore this email; your password stays the same.`,
      };
    case 'admin_invite':
      return {
        subject: `${inviter} invited you to run ${BRAND}`,
        preheader: 'An invitation to the back office',
        heading: 'Join the shop team',
        greeting: hello,
        body: `${inviter} invited you to help run the ${BRAND} back office (orders, flower stock and customers). Press the button below to accept.`,
        button: 'Accept invitation',
        note: `This invitation works once, within ${ADMIN_INVITE_TTL_DAYS} days. If you do not know the sender, ignore this email.`,
      };
  }
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

const FONT = "Lexend, Mitr, -apple-system, 'Segoe UI', Tahoma, 'Noto Sans Thai', sans-serif";

export function renderEmail(kind: EmailKind, locale: Locale, data: TemplateData): RenderedEmail {
  const copy = copyFor(kind, locale, data);
  const common = COMMON[locale];
  const e = escapeHtml;
  const link = e(data.link);
  // The logo is a PNG on the web app (Gmail shows no SVG). When images are blocked, its alt text
  // shows the shop name in the same place, styled like the heading.
  const logo = e(`${data.origin.replace(/\/+$/, '')}${BRAND_EMAIL_LOGO.path}`);

  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${e(copy.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${c.background};">
<div style="display:none;max-height:0;overflow:hidden;">${e(copy.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.background};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:0 8px 16px;font-family:${FONT};font-size:20px;font-weight:500;line-height:${BRAND_EMAIL_LOGO.height}px;color:${c.ink};">
<img src="${logo}" width="${BRAND_EMAIL_LOGO.width}" height="${BRAND_EMAIL_LOGO.height}" alt="${BRAND}" style="display:block;border:0;outline:none;text-decoration:none;font-family:${FONT};font-size:20px;font-weight:500;color:${c.ink};">
</td></tr>
<tr><td style="background:${c.cloud};border-radius:28px;padding:32px 24px;box-shadow:0 1px 2px rgba(110,80,50,.07),0 6px 14px rgba(110,80,50,.10);font-family:${FONT};color:${c.ink};">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.4;font-weight:500;color:${c.ink};">${e(copy.heading)}</h1>
<p style="margin:0 0 8px;font-size:16px;line-height:1.65;color:${c.ink};">${e(copy.greeting)}</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.65;color:${c.ink};">${e(copy.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:${c.ink};">
<a href="${link}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:500;line-height:20px;color:${c.cloud};text-decoration:none;border-radius:999px;">${e(copy.button)}</a>
</td></tr></table>
<p style="margin:24px 0 4px;font-size:13px;line-height:1.6;color:${c.muted};">${e(common.fallback)}</p>
<p style="margin:0 0 24px;font-size:13px;line-height:1.6;word-break:break-all;"><a href="${link}" style="color:${c['olive-text']};">${link}</a></p>
<p style="margin:0;padding-top:16px;border-top:1px solid ${c.line};font-size:13px;line-height:1.6;color:${c.muted};">${e(copy.note)}</p>
</td></tr>
<tr><td style="padding:16px 8px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${c.muted};">${e(common.footer)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    copy.heading,
    '',
    copy.greeting,
    copy.body,
    '',
    `${copy.button}: ${data.link}`,
    '',
    copy.note,
    '',
    '—',
    common.footer,
  ].join('\n');

  return { subject: copy.subject, html, text };
}
