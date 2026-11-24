import type { AuthResponse, RegisterRequest, VerifyEmailResponse } from '@bloom-builder/shared';
import { type APIRequestContext, expect } from '@playwright/test';

// (M5.2) Accounts must confirm their email before signing in. The e2e api runs with NODE_ENV=test,
// which keeps every email in memory behind GET /dev/outbox?to=<email> (never sent through Brevo).

export type EmailKind = 'verify_email' | 'reset_password' | 'admin_invite';

export interface OutboxEmail {
  kind: EmailKind;
  locale: 'th' | 'en';
  to: string;
  subject: string;
  link: string;
  html: string;
  text: string;
  at: string;
}

/** The newest email of `kind` to `email` (waits a little: sending happens inside the request). */
export async function lastEmail(
  request: APIRequestContext,
  api: string,
  email: string,
  kind: EmailKind,
): Promise<OutboxEmail> {
  let found: OutboxEmail | undefined;
  await expect
    .poll(
      async () => {
        const res = await request.get(`${api}/dev/outbox?to=${encodeURIComponent(email)}`);
        const list = (await res.json()) as OutboxEmail[];
        found = list.find((m) => m.kind === kind);
        return Boolean(found);
      },
      { message: `${kind} email to ${email}` },
    )
    .toBe(true);
  return found!;
}

/** The link's path + query without the origin (open it on the test's own baseURL). */
export function linkPath(link: string): string {
  const url = new URL(link);
  return `${url.pathname}${url.search}`;
}

/** Signs up and opens the confirmation link through the api: a confirmed, signed-in account. */
export async function signUp(
  request: APIRequestContext,
  api: string,
  body: RegisterRequest,
): Promise<AuthResponse> {
  const res = await request.post(`${api}/auth/register`, { data: body });
  expect(res.status(), await res.text()).toBe(201);
  const { link } = await lastEmail(request, api, body.email, 'verify_email');
  const token = new URL(link).searchParams.get('token');
  const verified = await request.post(`${api}/auth/verify-email`, { data: { token } });
  expect(verified.status()).toBe(200);
  return (await verified.json()) as VerifyEmailResponse;
}
