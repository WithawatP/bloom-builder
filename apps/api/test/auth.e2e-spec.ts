import type { ApiError, AuthResponse, UserProfile } from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import {
  bearer,
  closeTestApp,
  createAdmin,
  createTestApp,
  refreshCookieOf,
  registerUser,
  type TestContext,
  uniqueEmail,
  verifyEmail,
} from './utils/test-app';

describe('auth (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  async function disable(userId: string): Promise<void> {
    await ctx.connection
      .collection('users')
      .updateOne({ _id: new Types.ObjectId(userId) }, { $set: { isDisabled: true } });
  }

  describe('POST /auth/register', () => {
    it('creates an unconfirmed customer, emails a link, and signs in only when it is opened (M5.2)', async () => {
      const email = uniqueEmail();
      const res = await http()
        .post('/auth/register')
        .send({ email: email.toUpperCase(), password: 'correct horse battery', name: 'Jane' })
        .expect(201);
      expect(res.body).toEqual({ email });
      expect(refreshCookieOf(res)).toBeUndefined();

      const stored = await ctx.connection
        .collection('users')
        .findOne({ email }, { projection: { passwordHash: 1, emailVerifiedAt: 1 } });
      expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
      expect(stored?.emailVerifiedAt).toBeNull();

      const verified = await verifyEmail(ctx, email);
      const body = verified.body as AuthResponse;
      expect(body.tokenType).toBe('Bearer');
      expect(body.expiresIn).toBe(900);
      expect(body.user).toMatchObject({
        email,
        role: 'customer',
        name: 'Jane',
        phone: null,
        locale: 'th',
        authProviders: ['local'],
      });
      expect(JSON.stringify(body)).not.toContain('passwordHash');

      const cookie = (verified.headers['set-cookie'] as unknown as string[]).find((c) =>
        c.startsWith('bb_refresh='),
      );
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/Path=\/auth/);
      expect(cookie).toMatch(/SameSite=Lax/i);
    });

    it('rejects a duplicate email (case-insensitive) with 409 EMAIL_TAKEN', async () => {
      const { email } = await registerUser(ctx);
      const res = await http()
        .post('/auth/register')
        .send({ email: email.toUpperCase(), password: 'another password', name: 'X' })
        .expect(409);
      expect((res.body as ApiError).code).toBe('EMAIL_TAKEN');
    });

    it('returns VALIDATION_ERROR with field details, and never lets clients pick a role', async () => {
      const res = await http()
        .post('/auth/register')
        .send({ email: 'not-an-email', password: 'short', name: '' })
        .expect(400);
      const body = res.body as ApiError & { details: { path: string }[] };
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details.map((d) => d.path).sort()).toEqual(['email', 'name', 'password']);

      const withRole = await http()
        .post('/auth/register')
        .send({ email: uniqueEmail(), password: 'long enough pw', name: 'A', role: 'admin' })
        .expect(400);
      expect((withRole.body as ApiError).code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /auth/login', () => {
    it('signs in with the right password', async () => {
      const user = await registerUser(ctx);
      const res = await http()
        .post('/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(200);
      expect((res.body as AuthResponse).user.id).toBe(user.userId);
      expect(refreshCookieOf(res)).toBeDefined();
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const user = await registerUser(ctx);
      const wrong = await http()
        .post('/auth/login')
        .send({ email: user.email, password: 'wrong password' })
        .expect(401);
      const unknown = await http()
        .post('/auth/login')
        .send({ email: uniqueEmail('ghost'), password: 'whatever' })
        .expect(401);
      expect(wrong.body).toEqual(unknown.body);
      expect((wrong.body as ApiError).code).toBe('AUTH_INVALID_CREDENTIALS');
    });
  });

  describe('GET /me with the access token', () => {
    it('returns the profile', async () => {
      const user = await registerUser(ctx);
      const res = await http().get('/me').set(bearer(user.accessToken)).expect(200);
      expect((res.body as UserProfile).email).toBe(user.email);
    });

    it('rejects missing and forged tokens with 401 AUTH_UNAUTHORIZED', async () => {
      const missing = await http().get('/me').expect(401);
      expect((missing.body as ApiError).code).toBe('AUTH_UNAUTHORIZED');
      const forged = await http().get('/me').set(bearer('not.a.jwt')).expect(401);
      expect((forged.body as ApiError).code).toBe('AUTH_UNAUTHORIZED');
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the refresh token on every call', async () => {
      const user = await registerUser(ctx);
      const first = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(200);
      const rotated = refreshCookieOf(first);
      expect(rotated).toBeDefined();
      expect(rotated).not.toBe(user.refreshCookie);
      expect((first.body as AuthResponse).user.id).toBe(user.userId);

      // The new access token works.
      await http()
        .get('/me')
        .set(bearer((first.body as AuthResponse).accessToken))
        .expect(200);
      // The new refresh token works once more.
      await http().post('/auth/refresh').set('Cookie', rotated!).expect(200);
    });

    /** Ends the grace window of the session's previous refresh token (as if 10 s went by). */
    async function endGrace(userId: string): Promise<void> {
      await ctx.connection
        .collection('refreshSessions')
        .updateMany(
          { userId: new Types.ObjectId(userId) },
          { $set: { previousUntil: new Date(Date.now() - 1000) } },
        );
    }

    it('treats reuse of an old refresh token after the grace window as theft and revokes the session', async () => {
      const user = await registerUser(ctx);
      const first = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(200);
      const rotated = refreshCookieOf(first)!;
      await endGrace(user.userId);

      const replay = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(401);
      expect((replay.body as ApiError).code).toBe('AUTH_REFRESH_INVALID');

      // The legitimate holder's newer token is dead too, and so is its access token.
      await http().post('/auth/refresh').set('Cookie', rotated).expect(401);
      await http()
        .get('/me')
        .set(bearer((first.body as AuthResponse).accessToken))
        .expect(401);
    });

    it('accepts the previous token once within the grace window: a reload that lost the rotation stays signed in (#4)', async () => {
      const user = await registerUser(ctx);
      // The reload cuts this answer off: the browser never stores its cookie.
      const lost = await http().post('/auth/refresh').set('Cookie', user.refreshCookie).expect(200);
      // The reloaded page sends the old cookie again and gets the same new token back.
      const again = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(200);
      expect(refreshCookieOf(again)).toBeDefined();
      const jtiOf = (cookie: string) =>
        (
          JSON.parse(Buffer.from(cookie.split('=')[1]!.split('.')[1]!, 'base64url').toString()) as {
            jti: string;
          }
        ).jti;
      expect(jtiOf(refreshCookieOf(again)!)).toBe(jtiOf(refreshCookieOf(lost)!));
      await http()
        .get('/me')
        .set(bearer((again.body as AuthResponse).accessToken))
        .expect(200);
      // The session carries on.
      const next = await http()
        .post('/auth/refresh')
        .set('Cookie', refreshCookieOf(again)!)
        .expect(200);
      await http().post('/auth/refresh').set('Cookie', refreshCookieOf(next)!).expect(200);
    });

    it('answers two refreshes racing with the same cookie with the same token (#4)', async () => {
      const user = await registerUser(ctx);
      const [a, b] = await Promise.all([
        http().post('/auth/refresh').set('Cookie', user.refreshCookie),
        http().post('/auth/refresh').set('Cookie', user.refreshCookie),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(refreshCookieOf(a)).toBeDefined();
      // Whichever answer the browser keeps, its cookie works.
      await http().post('/auth/refresh').set('Cookie', refreshCookieOf(b)!).expect(200);
    });

    it('accepts the previous token only once: a second reuse inside the window revokes the session', async () => {
      const user = await registerUser(ctx);
      const first = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(200);
      await http().post('/auth/refresh').set('Cookie', user.refreshCookie).expect(200);
      await http().post('/auth/refresh').set('Cookie', user.refreshCookie).expect(401);
      await http().post('/auth/refresh').set('Cookie', refreshCookieOf(first)!).expect(401);
    });

    it('does not accept a token two rotations old, even within the window', async () => {
      const user = await registerUser(ctx);
      const first = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(200);
      const second = await http()
        .post('/auth/refresh')
        .set('Cookie', refreshCookieOf(first)!)
        .expect(200);
      await http().post('/auth/refresh').set('Cookie', user.refreshCookie).expect(401);
      await http().post('/auth/refresh').set('Cookie', refreshCookieOf(second)!).expect(401);
    });

    it('rejects a missing or tampered cookie', async () => {
      const missing = await http().post('/auth/refresh').expect(401);
      expect((missing.body as ApiError).code).toBe('AUTH_REFRESH_INVALID');
      await http().post('/auth/refresh').set('Cookie', 'bb_refresh=garbage').expect(401);
    });
  });

  describe('POST /auth/logout', () => {
    it('ends the session: refresh and the access token stop working', async () => {
      const user = await registerUser(ctx);
      const res = await http().post('/auth/logout').set('Cookie', user.refreshCookie).expect(204);
      expect(refreshCookieOf(res)).toBeUndefined(); // cleared

      await http().post('/auth/refresh').set('Cookie', user.refreshCookie).expect(401);
      await http().get('/me').set(bearer(user.accessToken)).expect(401);
    });

    it('succeeds without a cookie', async () => {
      await http().post('/auth/logout').expect(204);
    });
  });

  describe('disabled accounts', () => {
    it('cannot log in (403 AUTH_ACCOUNT_DISABLED) but a wrong password still says invalid credentials', async () => {
      const user = await registerUser(ctx);
      await disable(user.userId);

      const res = await http()
        .post('/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(403);
      expect((res.body as ApiError).code).toBe('AUTH_ACCOUNT_DISABLED');

      const wrong = await http()
        .post('/auth/login')
        .send({ email: user.email, password: 'wrong password' })
        .expect(401);
      expect((wrong.body as ApiError).code).toBe('AUTH_INVALID_CREDENTIALS');
    });

    it('lose access immediately: existing access and refresh tokens are refused', async () => {
      const user = await registerUser(ctx);
      await disable(user.userId);

      const me = await http().get('/me').set(bearer(user.accessToken)).expect(403);
      expect((me.body as ApiError).code).toBe('AUTH_ACCOUNT_DISABLED');

      const refresh = await http()
        .post('/auth/refresh')
        .set('Cookie', user.refreshCookie)
        .expect(403);
      expect((refresh.body as ApiError).code).toBe('AUTH_ACCOUNT_DISABLED');
    });
  });

  describe('role guard', () => {
    it('lets admins into /admin routes and keeps customers out with 403 FORBIDDEN', async () => {
      const customer = await registerUser(ctx);
      const admin = await createAdmin(ctx);

      const denied = await http()
        .get('/admin/flowers')
        .set(bearer(customer.accessToken))
        .expect(403);
      expect((denied.body as ApiError).code).toBe('FORBIDDEN');

      await http().get('/admin/flowers').set(bearer(admin.accessToken)).expect(200);

      const anonymous = await http().get('/admin/flowers').expect(401);
      expect((anonymous.body as ApiError).code).toBe('AUTH_UNAUTHORIZED');
    });

    it('applies a demotion on the next request (role is not trusted from the token)', async () => {
      const admin = await createAdmin(ctx);
      await ctx.connection
        .collection('users')
        .updateOne({ _id: new Types.ObjectId(admin.userId) }, { $set: { role: 'customer' } });
      await http().get('/admin/flowers').set(bearer(admin.accessToken)).expect(403);
    });
  });

  describe('PATCH /me and /me/password', () => {
    it('updates name, phone and locale but not email or role', async () => {
      const user = await registerUser(ctx);
      const res = await http()
        .patch('/me')
        .set(bearer(user.accessToken))
        .send({ name: 'New Name', phone: '0812345678', locale: 'en' })
        .expect(200);
      expect(res.body).toMatchObject({ name: 'New Name', phone: '0812345678', locale: 'en' });

      const cleared = await http()
        .patch('/me')
        .set(bearer(user.accessToken))
        .send({ phone: null })
        .expect(200);
      expect((cleared.body as UserProfile).phone).toBeNull();

      await http().patch('/me').set(bearer(user.accessToken)).send({ role: 'admin' }).expect(400);
    });

    it('changes the password, signs out other sessions and keeps the current one', async () => {
      const user = await registerUser(ctx);
      const other = await http()
        .post('/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(200);
      const otherCookie = refreshCookieOf(other)!;

      const wrong = await http()
        .patch('/me/password')
        .set(bearer(user.accessToken))
        .send({ currentPassword: 'not it at all', newPassword: 'brand new password' })
        .expect(400);
      expect((wrong.body as ApiError).code).toBe('AUTH_CURRENT_PASSWORD_INCORRECT');

      await http()
        .patch('/me/password')
        .set(bearer(user.accessToken))
        .send({ currentPassword: user.password, newPassword: 'brand new password' })
        .expect(204);

      await http().post('/auth/refresh').set('Cookie', otherCookie).expect(401);
      await http().post('/auth/refresh').set('Cookie', user.refreshCookie).expect(200);

      await http()
        .post('/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(401);
      await http()
        .post('/auth/login')
        .send({ email: user.email, password: 'brand new password' })
        .expect(200);
    });
  });

  describe('OpenAPI', () => {
    it('serves the document at /docs-json outside production', async () => {
      const res = await http().get('/docs-json').expect(200);
      const doc = res.body as { paths: Record<string, unknown> };
      expect(Object.keys(doc.paths)).toEqual(
        expect.arrayContaining(['/auth/register', '/me/addresses', '/catalog', '/admin/flowers']),
      );
    });
  });
});
