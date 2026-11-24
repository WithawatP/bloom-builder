import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type {
  AuthResponse,
  RegisterRequest,
  UserRole,
  VerifyEmailResponse,
} from '@bloom-builder/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { type Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { EmailKind } from '../../src/email/email-provider';
import { LogEmailProvider } from '../../src/email/log-email.provider';

export interface TestContext {
  app: INestApplication<App>;
  connection: Connection;
  replSet: MongoMemoryReplSet;
}

export interface TestAppOptions {
  /** Extra environment for this app (set before AppModule loads), e.g. STRIPE_WEBHOOK_SECRET. */
  env?: Record<string, string>;
  /** Override providers, e.g. the payment provider. */
  configure?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/** Boots the full AppModule against an in-memory replica set rs0 (same as production topology). */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestContext> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 } });
  process.env.MONGODB_URI = replSet.getUri('bloom_builder_test');
  // Emails are kept in memory (LogEmailProvider); rate limits off unless a spec turns them on —
  // every spec signs up many accounts from 127.0.0.1.
  process.env.EMAIL_PROVIDER = 'log';
  process.env.RATE_LIMITS = 'off';
  Object.assign(process.env, options.env);

  // Imported after MONGODB_URI is set: ConfigModule validates env when the module loads.
  const { AppModule } = await import('../../src/app.module.js');
  const { setupApp } = await import('../../src/app.setup.js');

  const builder = Test.createTestingModule({ imports: [AppModule] });
  const moduleRef = await (options.configure?.(builder) ?? builder).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ rawBody: true });
  setupApp(app);
  await app.init();
  const connection = app.get<Connection>(getConnectionToken());
  await connection.asPromise();
  // Unique indexes (email, slug, province) must exist before tests rely on them.
  await Promise.all(Object.values(connection.models).map((model) => model.syncIndexes()));
  return { app, connection, replSet };
}

export async function closeTestApp(ctx: TestContext | undefined): Promise<void> {
  await ctx?.app.close();
  await ctx?.replSet.stop();
}

let counter = 0;
export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}${counter}-${Date.now()}@example.com`;
}

/** The `name=value` of the refresh cookie from a response, for sending back as `Cookie`. */
export function refreshCookieOf(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const cookie = cookies.find((c) => c.startsWith('bb_refresh='));
  const pair = cookie?.split(';')[0];
  return pair && pair !== 'bb_refresh=' ? pair : undefined;
}

export interface SignedIn {
  accessToken: string;
  refreshCookie: string;
  userId: string;
  email: string;
  password: string;
}

/** The emails LogEmailProvider "sent" in this app. */
export function outbox(ctx: TestContext): LogEmailProvider {
  return ctx.app.get(LogEmailProvider);
}

/** The token of the newest email of `kind` to `email` (from its link's `?token=`). */
export function emailToken(ctx: TestContext, email: string, kind: EmailKind): string {
  const message = outbox(ctx).last(email, kind);
  if (!message) throw new Error(`no ${kind} email to ${email}`);
  const token = new URL(message.link).searchParams.get('token');
  if (!token) throw new Error(`no token in ${message.link}`);
  return token;
}

function signedIn(res: request.Response, password: string): SignedIn {
  const auth = res.body as AuthResponse;
  const refreshCookie = refreshCookieOf(res);
  if (!refreshCookie) throw new Error('no refresh cookie');
  return {
    accessToken: auth.accessToken,
    refreshCookie,
    userId: auth.user.id,
    email: auth.user.email,
    password,
  };
}

/** Signs up without confirming the email (M5.2): the account exists but cannot sign in yet. */
export async function registerUnverified(
  ctx: TestContext,
  overrides: Partial<RegisterRequest> = {},
): Promise<RegisterRequest> {
  const body: RegisterRequest = {
    email: uniqueEmail(),
    password: 'correct horse battery',
    name: 'Test User',
    ...overrides,
  };
  await request(ctx.app.getHttpServer()).post('/auth/register').send(body).expect(201);
  return body;
}

/** Opens the newest confirmation link sent to `email` (signs in). */
export async function verifyEmail(
  ctx: TestContext,
  email: string,
): Promise<request.Response & { body: VerifyEmailResponse }> {
  return request(ctx.app.getHttpServer())
    .post('/auth/verify-email')
    .send({ token: emailToken(ctx, email, 'verify_email') })
    .expect(200);
}

/** Signs up and opens the emailed confirmation link (M5.2) — a signed-in, confirmed customer. */
export async function registerUser(
  ctx: TestContext,
  overrides: Partial<RegisterRequest> = {},
): Promise<SignedIn> {
  const body = await registerUnverified(ctx, overrides);
  const res = await verifyEmail(ctx, body.email);
  return signedIn(res, body.password);
}

export async function setRole(ctx: TestContext, userId: string, role: UserRole): Promise<void> {
  await ctx.connection
    .collection('users')
    .updateOne({ _id: new Types.ObjectId(userId) }, { $set: { role } });
}

/** A registered user promoted to admin. Roles are re-read per request, so the token stays valid. */
export async function createAdmin(ctx: TestContext): Promise<SignedIn> {
  const admin = await registerUser(ctx, { email: uniqueEmail('admin') });
  await setRole(ctx, admin.userId, 'admin');
  return admin;
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
