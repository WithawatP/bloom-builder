import {
  type ApiError,
  type AuthResponse,
  BRAND_NAME,
  type EmailSentResponse,
  type VerifyEmailResponse,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import {
  bearer,
  closeTestApp,
  createTestApp,
  emailToken,
  outbox,
  refreshCookieOf,
  type TestContext,
  uniqueEmail,
} from './utils/test-app';

// M5.2: sign-up → confirm by email → sign in; forgot/reset password; abuse limits (on here, unlike
// the other specs). Each test uses its own client IP (X-Forwarded-For; trusted from loopback
// outside production) so the per-IP limits of one test do not leak into the next.
describe('account emails (e2e)', () => {
  let ctx: TestContext;
  let ipCounter = 0;
  const nextIp = () => `203.0.113.${++ipCounter}`;
  const http = () => request(ctx.app.getHttpServer());
  const password = 'correct horse battery';
  const flowerId = new Types.ObjectId().toHexString();

  beforeAll(async () => {
    ctx = await createTestApp({
      env: { RATE_LIMITS: 'on', WEB_ORIGIN: 'http://localhost:3000,http://192.168.1.20:3000' },
    });
  });
  afterAll(async () => {
    await closeTestApp(ctx);
  });

  function signUp(email: string, extra: Record<string, unknown> = {}, ip = nextIp()) {
    return http()
      .post('/auth/register')
      .set('X-Forwarded-For', ip)
      .send({ email, password, name: 'Malee', ...extra });
  }
  function login(email: string, pw = password, ip = nextIp(), extra: Record<string, unknown> = {}) {
    return http()
      .post('/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email, password: pw, ...extra });
  }
  const users = () => ctx.connection.collection('users');
  const tokens = () => ctx.connection.collection('emailTokens');

  describe('confirming the email', () => {
    it('sign up → cannot sign in → open the link → signed in, back where they were', async () => {
      const email = uniqueEmail('verify');
      const bouquet = { stems: [{ flowerId, slot: 2 }], paperId: flowerId, ribbonId: null };
      const res = await signUp(email, { locale: 'en', next: '/builder?resume=order', bouquet });
      expect(res.status).toBe(201);
      expect(res.body as EmailSentResponse).toEqual({ email });
      expect(refreshCookieOf(res)).toBeUndefined();

      // Wrong password: the same 401 as for anyone; right password: 403 EMAIL_NOT_VERIFIED.
      expect((await login(email, 'wrong password')).status).toBe(401);
      const blocked = await login(email);
      expect(blocked.status).toBe(403);
      expect(blocked.body).toMatchObject({ code: 'EMAIL_NOT_VERIFIED', details: { email } });

      const sent = outbox(ctx).last(email, 'verify_email')!;
      expect(sent.locale).toBe('en');
      expect(sent.subject).toBe(`Confirm your email · ${BRAND_NAME}`);
      expect(sent.link).toMatch(/^http:\/\/localhost:3000\/en\/verify-email\?token=[\w-]{43}$/);
      expect(sent.html).toContain(sent.link.replace(/&/g, '&amp;'));
      expect(sent.text).toContain(sent.link);
      // Only the hash is stored.
      const token = emailToken(ctx, email, 'verify_email');
      expect(await tokens().countDocuments({ tokenHash: token })).toBe(0);

      const verified = await http().post('/auth/verify-email').send({ token }).expect(200);
      const body = verified.body as VerifyEmailResponse;
      expect(body.user.email).toBe(email);
      expect(body.next).toBe('/builder?resume=order');
      expect(body.bouquet).toEqual(bouquet);
      expect(refreshCookieOf(verified)).toBeDefined();
      await http().get('/me').set(bearer(body.accessToken)).expect(200);

      const stored = await users().findOne({ email });
      expect(stored?.emailVerifiedAt).toBeInstanceOf(Date);
      expect(stored?.unverifiedExpiresAt).toBeUndefined();
      expect((await login(email)).status).toBe(200);

      // The link works once.
      const again = await http().post('/auth/verify-email').send({ token }).expect(400);
      expect(again.body).toEqual(
        expect.objectContaining({ code: 'AUTH_LINK_INVALID', details: { reason: 'used' } }),
      );
    });

    it('an expired link says so and offers a new one; an unknown one does not', async () => {
      const email = uniqueEmail('expired');
      await signUp(email).expect(201);
      const token = emailToken(ctx, email, 'verify_email');
      await tokens().updateOne(
        { userId: (await users().findOne({ email }))!._id },
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );
      const res = await http().post('/auth/verify-email').send({ token }).expect(400);
      expect((res.body as ApiError).details).toEqual({ reason: 'expired', email });

      const unknown = await http()
        .post('/auth/verify-email')
        .send({ token: 'x'.repeat(43) })
        .expect(400);
      expect((unknown.body as ApiError).details).toEqual({ reason: 'unknown' });
    });

    it('resend: a new link that keeps where the sign-up was going; nothing for other addresses', async () => {
      const email = uniqueEmail('resend');
      await signUp(email, { next: '/builder?resume=save' }).expect(201);
      const first = emailToken(ctx, email, 'verify_email');
      await ctx.connection.collection('rateLimits').deleteMany({}); // skip the 1-minute wait
      const res = await http()
        .post('/auth/verify-email/resend')
        .set('X-Forwarded-For', nextIp())
        .send({ email })
        .expect(202);
      expect(res.body).toEqual({ email });
      const second = emailToken(ctx, email, 'verify_email');
      expect(second).not.toBe(first);
      const verified = await http().post('/auth/verify-email').send({ token: second }).expect(200);
      expect((verified.body as VerifyEmailResponse).next).toBe('/builder?resume=save');

      // Unknown and already-confirmed addresses get the same answer and no email.
      const before = outbox(ctx).messages().length;
      for (const other of [uniqueEmail('ghost'), email]) {
        await ctx.connection.collection('rateLimits').deleteMany({});
        const same = await http()
          .post('/auth/verify-email/resend')
          .set('X-Forwarded-For', nextIp())
          .send({ email: other })
          .expect(202);
        expect(same.body).toEqual({ email: other });
      }
      expect(outbox(ctx).messages()).toHaveLength(before);
    });

    it('signing up again before confirming replaces the sign-up; after confirming it is EMAIL_TAKEN', async () => {
      const email = uniqueEmail('again');
      await signUp(email, { name: 'First' }).expect(201);
      await ctx.connection.collection('rateLimits').deleteMany({});
      await signUp(email, { name: 'Second', password: 'another password' }).expect(201);
      expect(await users().countDocuments({ email })).toBe(1);
      await http()
        .post('/auth/verify-email')
        .send({ token: emailToken(ctx, email, 'verify_email') })
        .expect(200);
      expect((await login(email, 'another password')).status).toBe(200);
      expect((await users().findOne({ email }))?.name).toBe('Second');

      await ctx.connection.collection('rateLimits').deleteMany({});
      const taken = await signUp(email);
      expect(taken.status).toBe(409);
      expect((taken.body as ApiError).code).toBe('EMAIL_TAKEN');
    });

    it('unconfirmed accounts carry a TTL date (deleted after 7 days by MongoDB)', async () => {
      const email = uniqueEmail('ttl');
      const before = Date.now();
      await signUp(email).expect(201);
      const user = await users().findOne({ email });
      const days = ((user?.unverifiedExpiresAt as Date).getTime() - before) / 86_400_000;
      expect(days).toBeGreaterThan(6.99);
      expect(days).toBeLessThan(7.01);
      const ttl = (await users().listIndexes().toArray()).find(
        (i) => i.key.unverifiedExpiresAt === 1,
      );
      expect(ttl?.expireAfterSeconds).toBe(0);
    });

    it('links point at the web origin the request came from, when it is allowed', async () => {
      const lan = uniqueEmail('lan');
      await signUp(lan, { locale: 'th' }).set('Origin', 'http://192.168.1.20:3000').expect(201);
      const th = outbox(ctx).last(lan, 'verify_email')!;
      expect(th.link).toMatch(/^http:\/\/192\.168\.1\.20:3000\/th\/verify-email\?token=/);
      expect(th.subject).toBe(`ยืนยันอีเมลของคุณ · ${BRAND_NAME}`);
      expect(th.html).toContain('lang="th"');

      const evil = uniqueEmail('evil');
      await signUp(evil).set('Origin', 'https://evil.example').expect(201);
      expect(outbox(ctx).last(evil)!.link).toMatch(/^http:\/\/localhost:3000\//);
    });
  });

  describe('forgot / reset password', () => {
    async function confirmedUser() {
      const email = uniqueEmail('reset');
      await signUp(email).expect(201);
      await http()
        .post('/auth/verify-email')
        .send({ token: emailToken(ctx, email, 'verify_email') })
        .expect(200);
      await ctx.connection.collection('rateLimits').deleteMany({});
      return email;
    }

    it('answers the same for unknown addresses and sends nothing', async () => {
      const ghost = uniqueEmail('nobody');
      const res = await http()
        .post('/auth/forgot-password')
        .set('X-Forwarded-For', nextIp())
        .send({ email: ghost })
        .expect(202);
      expect(res.body).toEqual({ email: ghost });
      expect(outbox(ctx).messages(ghost)).toHaveLength(0);
    });

    it('new password: old sessions stop working, the link works once, then signed in', async () => {
      const email = await confirmedUser();
      const old = (await login(email)).body as AuthResponse;
      const oldLogin = await login(email);
      const oldCookie = refreshCookieOf(oldLogin)!;

      await http()
        .post('/auth/forgot-password')
        .set('X-Forwarded-For', nextIp())
        .send({ email })
        .expect(202);
      const sent = outbox(ctx).last(email, 'reset_password')!;
      expect(sent.link).toMatch(/\/th\/reset-password\?token=/);
      const token = emailToken(ctx, email, 'reset_password');

      const reset = await http()
        .post('/auth/reset-password')
        .send({ token, password: 'brand new password' })
        .expect(200);
      const fresh = reset.body as AuthResponse;
      await http().get('/me').set(bearer(fresh.accessToken)).expect(200);

      // Every older session is gone: access token and refresh cookie.
      await http().get('/me').set(bearer(old.accessToken)).expect(401);
      await http().post('/auth/refresh').set('Cookie', oldCookie).expect(401);
      expect((await login(email)).status).toBe(401);
      expect((await login(email, 'brand new password')).status).toBe(200);

      const reused = await http()
        .post('/auth/reset-password')
        .send({ token, password: 'yet another password' })
        .expect(400);
      expect((reused.body as ApiError).details).toEqual({ reason: 'used' });
    });

    it('an earlier reset link dies with the first one used; reset also confirms the email', async () => {
      const email = uniqueEmail('unconfirmed-reset');
      await signUp(email).expect(201);
      await ctx.connection.collection('rateLimits').deleteMany({});
      await http().post('/auth/forgot-password').set('X-Forwarded-For', nextIp()).send({ email });
      const first = emailToken(ctx, email, 'reset_password');
      await ctx.connection.collection('rateLimits').deleteMany({});
      await http().post('/auth/forgot-password').set('X-Forwarded-For', nextIp()).send({ email });
      const second = emailToken(ctx, email, 'reset_password');

      await http()
        .post('/auth/reset-password')
        .send({ token: second, password: 'reset password 1' })
        .expect(200);
      const stale = await http()
        .post('/auth/reset-password')
        .send({ token: first, password: 'reset password 2' })
        .expect(400);
      expect((stale.body as ApiError).details).toEqual({ reason: 'used' });
      expect((await users().findOne({ email }))?.emailVerifiedAt).toBeInstanceOf(Date);
      expect((await login(email, 'reset password 1')).status).toBe(200);
    });

    it('an expired reset link offers a new one', async () => {
      const email = await confirmedUser();
      await http().post('/auth/forgot-password').set('X-Forwarded-For', nextIp()).send({ email });
      const token = emailToken(ctx, email, 'reset_password');
      await tokens().updateMany(
        { purpose: 'reset_password' },
        { $set: { expiresAt: new Date(Date.now() - 1) } },
      );
      const res = await http()
        .post('/auth/reset-password')
        .send({ token, password: 'whatever password' })
        .expect(400);
      expect((res.body as ApiError).details).toEqual({ reason: 'expired', email });
    });
  });

  describe('rate limits (429)', () => {
    it('one email per address per minute, with the wait in the body and Retry-After', async () => {
      const email = uniqueEmail('cooldown');
      await signUp(email).expect(201);
      const res = await http()
        .post('/auth/verify-email/resend')
        .set('X-Forwarded-For', nextIp())
        .send({ email })
        .expect(429);
      const wait = (res.body as ApiError & { details: { retryAfterSeconds: number } }).details
        .retryAfterSeconds;
      expect((res.body as ApiError).code).toBe('RATE_LIMITED');
      expect(wait).toBeGreaterThan(50);
      expect(wait).toBeLessThanOrEqual(60);
      expect(res.headers['retry-after']).toBe(String(wait));
      // The same for forgot-password: the limit is per address, whatever the email.
      await http()
        .post('/auth/forgot-password')
        .set('X-Forwarded-For', nextIp())
        .send({ email })
        .expect(429);
    });

    it('at most 5 emails an hour to one address', async () => {
      const email = uniqueEmail('hourly');
      await signUp(email).expect(201);
      for (let i = 0; i < 4; i += 1) {
        await ctx.connection
          .collection('rateLimits')
          .deleteOne({ _id: `email:cooldown:${email}` } as never);
        await http()
          .post('/auth/verify-email/resend')
          .set('X-Forwarded-For', nextIp())
          .send({ email })
          .expect(202);
      }
      await ctx.connection
        .collection('rateLimits')
        .deleteOne({ _id: `email:cooldown:${email}` } as never);
      await http()
        .post('/auth/verify-email/resend')
        .set('X-Forwarded-For', nextIp())
        .send({ email })
        .expect(429);
      expect(outbox(ctx).messages(email)).toHaveLength(5);
    });

    it('login: 10 tries per address per 15 minutes, 30 per IP', async () => {
      const email = uniqueEmail('guess');
      for (let i = 0; i < 10; i += 1) expect((await login(email, 'guess')).status).toBe(401);
      const blocked = await login(email, 'guess');
      expect(blocked.status).toBe(429);
      expect((blocked.body as ApiError).code).toBe('RATE_LIMITED');

      const ip = nextIp();
      for (let i = 0; i < 30; i += 1) {
        expect((await login(uniqueEmail('spray'), 'guess', ip)).status).toBe(401);
      }
      expect((await login(uniqueEmail('spray'), 'guess', ip)).status).toBe(429);
    });

    it('sign-up: 10 new accounts an hour from one IP', async () => {
      const ip = nextIp();
      for (let i = 0; i < 10; i += 1) await signUp(uniqueEmail('farm'), {}, ip).expect(201);
      const res = await signUp(uniqueEmail('farm'), {}, ip);
      expect(res.status).toBe(429);
    });
  });
});
