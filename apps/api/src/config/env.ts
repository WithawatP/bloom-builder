import { resolve } from 'node:path';
import type { PaymentProviderName } from '@bloom-builder/shared';

export type NodeEnv = 'development' | 'test' | 'production';

export interface Env {
  NODE_ENV: NodeEnv;
  MONGODB_URI: string;
  PORT: number;
  /** CORS origin(s) of the web app, comma-separated (see `webOrigins`). */
  WEB_ORIGIN: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  /** Access token lifetime. */
  JWT_ACCESS_TTL_SECONDS: number;
  /** Refresh token / session lifetime; extended on every refresh. */
  REFRESH_TOKEN_TTL_DAYS: number;
  /** `mock` (default; never in production) or `stripe` (needs both STRIPE_* keys). */
  PAYMENT_PROVIDER: PaymentProviderName;
  /** '' when unset (or left at the `sk_test_` placeholder). */
  STRIPE_SECRET_KEY: string;
  /** '' when unset — POST /webhooks/stripe then answers 404. */
  STRIPE_WEBHOOK_SECRET: string;
  /** Vercel Blob read-write token (`vercel_blob_rw_…`); '' = snapshots on local disk (non-production only). */
  BLOB_READ_WRITE_TOKEN: string;
  /** Where local snapshots are written (gitignored). */
  SNAPSHOT_DIR: string;
  /** Brevo API key (`xkeysib-…`), required outside tests (M5.2); '' only with NODE_ENV=test. */
  BREVO_API_KEY: string;
  /** Sender address verified in Brevo (a Gmail address works without an own domain). */
  EMAIL_FROM: string;
  /** Abuse limits (RATE_LIMITS in shared). `false` only outside production (tests, Playwright). */
  RATE_LIMITS_ENABLED: boolean;
  /**
   * The owner's email, lowercase: that account is always an active, confirmed admin (OwnerService).
   * Required outside tests; '' only with NODE_ENV=test.
   */
  OWNER_EMAIL: string;
  /**
   * (M7) The path the web app serves the api under (`/api`: Next proxies `/api/*` to the api), so
   * the refresh cookie is first-party on the web's own origin. '' = the web calls the api directly.
   */
  WEB_PROXY_PATH: string;
  /**
   * (M7) Shared with the web proxy, which sends it with the caller's IP (`x-bb-client-ip`): only a
   * request carrying it may name the client IP for rate limits. '' = that header is ignored.
   */
  PROXY_SECRET: string;
  /**
   * (M7) `Authorization: Bearer` secret of POST /internal/expire-reservations (cron-job.org).
   * '' = the route answers 404 (a long-running api expires reservations every minute itself).
   */
  CRON_SECRET: string;
}

const MIN_SECRET_LENGTH = 32;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * WEB_ORIGIN may list several origins, comma-separated — `pnpm dev:lan` allows both
 * http://localhost:3000 and http://<LAN IP>:3000 (a phone on the Wi-Fi).
 */
export function webOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/** Used only outside production so `pnpm dev` / tests work without setting secrets. */
export const DEV_JWT_ACCESS_SECRET = 'dev-only-access-secret-change-me-0123456789';
export const DEV_JWT_REFRESH_SECRET = 'dev-only-refresh-secret-change-me-0123456789';

function str(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  return typeof value === 'string' ? value.trim() : '';
}

function intInRange(
  raw: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
  errors: string[],
): number {
  const input = str(raw, key);
  const value = input === '' ? fallback : Number(input);
  if (!Number.isInteger(value) || value < min || value > max) {
    errors.push(`${key} must be an integer between ${min} and ${max}, got "${input}"`);
  }
  return value;
}

function nodeEnvOf(raw: Record<string, unknown>, errors: string[]): NodeEnv {
  const value = str(raw, 'NODE_ENV') || 'development';
  if (!['development', 'test', 'production'].includes(value)) {
    errors.push(`NODE_ENV must be development, test or production, got "${value}"`);
  }
  return value as NodeEnv;
}

function mongoUriOf(raw: Record<string, unknown>, errors: string[]): string {
  const value = str(raw, 'MONGODB_URI');
  if (!/^mongodb(\+srv)?:\/\//.test(value)) {
    errors.push('MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string');
  }
  return value;
}

export type DatabaseEnv = Pick<Env, 'NODE_ENV' | 'MONGODB_URI'>;

/** Scripts that only talk to the database (the seed, #6): no email, owner or payment settings. */
export function validateDatabaseEnv(raw: Record<string, unknown>): DatabaseEnv {
  const errors: string[] = [];
  const env = { NODE_ENV: nodeEnvOf(raw, errors), MONGODB_URI: mongoUriOf(raw, errors) };
  if (errors.length > 0) throw new Error(`Invalid environment:\n  - ${errors.join('\n  - ')}`);
  return env;
}

/** The database name in a MongoDB URI (`…/bloom-builder-prod?…` → `bloom-builder-prod`). */
export function databaseNameOf(uri: string): string {
  return /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri)?.[1] ?? '';
}

/** A random secret has many different characters; `aaaa…`, `abcabc…` or a word repeated do not. */
const MIN_DISTINCT_SECRET_CHARS = 12;
const PLACEHOLDER_SECRET = /change-?me|dev-only|example|placeholder|secret/i;

/**
 * (M7) What production needs beyond the checks every environment gets (validateEnv already refuses
 * a missing BREVO_API_KEY / EMAIL_FROM / OWNER_EMAIL / BLOB_READ_WRITE_TOKEN / JWT secret, the mock
 * payment provider without Stripe keys and RATE_LIMITS=off). docs/DEPLOY.md lists every variable.
 */
function productionErrors(
  raw: Record<string, unknown>,
  values: {
    mongoUri: string;
    webOrigin: string;
    secrets: Record<
      'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET' | 'CRON_SECRET' | 'PROXY_SECRET',
      string
    >;
    brevoKey: string;
    proxyPath: string;
  },
): string[] {
  const errors: string[] = [];
  const database = databaseNameOf(values.mongoUri);
  if (!/-prod$/.test(database)) {
    errors.push(
      `MONGODB_URI must name the production database (ending in -prod), got "${database}"`,
    );
  }
  const origins = webOrigins(values.webOrigin);
  if (origins.length === 0) {
    errors.push('WEB_ORIGIN is required in production (the web URL, https://…)');
  } else if (origins.some((o) => !/^https:\/\/[^/\s]+$/.test(o))) {
    errors.push(`WEB_ORIGIN must be https:// origins in production, got "${values.webOrigin}"`);
  }

  const dev = new Set([DEV_JWT_ACCESS_SECRET, DEV_JWT_REFRESH_SECRET]);
  for (const [key, value] of Object.entries(values.secrets)) {
    if (value === '') {
      // The JWT secrets already report themselves as missing.
      if (key === 'CRON_SECRET' || key === 'PROXY_SECRET') {
        errors.push(`${key} is required in production (see docs/DEPLOY.md)`);
      }
      continue;
    }
    if (dev.has(value) || PLACEHOLDER_SECRET.test(value)) {
      errors.push(`${key} is a development or placeholder value; generate a random one`);
    } else if (new Set(value).size < MIN_DISTINCT_SECRET_CHARS) {
      errors.push(`${key} does not look random; generate one (docs/DEPLOY.md)`);
    }
  }
  const filled = Object.entries(values.secrets).filter(([, v]) => v !== '');
  for (const [i, [key, value]] of filled.entries()) {
    const twin = filled.slice(i + 1).find(([, other]) => other === value);
    if (twin && !(key === 'JWT_ACCESS_SECRET' && twin[0] === 'JWT_REFRESH_SECRET')) {
      errors.push(`${key} and ${twin[0]} must differ`);
    }
  }

  if (values.brevoKey !== '' && !values.brevoKey.startsWith('xkeysib-')) {
    errors.push('BREVO_API_KEY must be a Brevo API key (xkeysib-…)');
  }
  if (values.proxyPath === '') {
    errors.push('WEB_PROXY_PATH is required in production (/api: the web proxies the api)');
  }
  // Vercel's Node helpers read the request body before Express does, so the Stripe webhook
  // would lose its raw body (signature check). NODEJS_HELPERS=0 turns them off.
  if (str(raw, 'VERCEL') === '1' && str(raw, 'NODEJS_HELPERS') !== '0') {
    errors.push('NODEJS_HELPERS=0 is required on Vercel (the Stripe webhook needs the raw body)');
  }
  return errors;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  const nodeEnv = nodeEnvOf(raw, errors);
  const isProduction = nodeEnv === 'production';
  const mongoUri = mongoUriOf(raw, errors);

  const port = intInRange(raw, 'PORT', 4000, 1, 65_535, errors);
  const webOrigin = str(raw, 'WEB_ORIGIN') || 'http://localhost:3000';

  const secret = (key: string, devFallback: string): string => {
    const value = str(raw, key);
    if (value === '') {
      if (isProduction) errors.push(`${key} is required in production`);
      return devFallback;
    }
    if (value.length < MIN_SECRET_LENGTH) {
      errors.push(`${key} must be at least ${MIN_SECRET_LENGTH} characters`);
    }
    return value;
  };
  const accessSecret = secret('JWT_ACCESS_SECRET', DEV_JWT_ACCESS_SECRET);
  const refreshSecret = secret('JWT_REFRESH_SECRET', DEV_JWT_REFRESH_SECRET);
  if (accessSecret === refreshSecret) {
    errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ');
  }

  const accessTtl = intInRange(raw, 'JWT_ACCESS_TTL_SECONDS', 900, 60, 86_400, errors);
  const refreshTtlDays = intInRange(raw, 'REFRESH_TOKEN_TTL_DAYS', 30, 1, 365, errors);

  // Payments (M4). The .env.example placeholders (`sk_test_`, `whsec_`) count as unset.
  const unlessPlaceholder = (key: string, placeholders: string[]) => {
    const value = str(raw, key);
    return placeholders.includes(value) ? '' : value;
  };
  const provider = str(raw, 'PAYMENT_PROVIDER') || 'mock';
  if (provider !== 'mock' && provider !== 'stripe') {
    errors.push(`PAYMENT_PROVIDER must be stripe or mock, got "${provider}"`);
  }
  const stripeKey = unlessPlaceholder('STRIPE_SECRET_KEY', ['sk_test_', 'sk_live_']);
  const stripeWebhookSecret = unlessPlaceholder('STRIPE_WEBHOOK_SECRET', ['whsec_']);
  if (provider === 'stripe') {
    if (!/^(sk|rk)_(test|live)_\w+$/.test(stripeKey)) {
      errors.push('PAYMENT_PROVIDER=stripe needs STRIPE_SECRET_KEY (sk_test_…)');
    }
    if (!/^whsec_\w+$/.test(stripeWebhookSecret)) {
      errors.push('PAYMENT_PROVIDER=stripe needs STRIPE_WEBHOOK_SECRET (whsec_…)');
    }
  }
  if (isProduction && provider === 'mock') {
    errors.push('PAYMENT_PROVIDER=mock is for development only; use stripe in production');
  }

  const blobToken = str(raw, 'BLOB_READ_WRITE_TOKEN');
  if (blobToken !== '' && !/^vercel_blob_rw_[A-Za-z\d]+_[A-Za-z\d]+$/.test(blobToken)) {
    errors.push('BLOB_READ_WRITE_TOKEN must look like vercel_blob_rw_<store>_<secret>');
  }
  if (isProduction && blobToken === '') {
    errors.push(
      'BLOB_READ_WRITE_TOKEN is required in production (local snapshot storage is dev-only)',
    );
  }
  const snapshotDir = resolve(
    str(raw, 'SNAPSHOT_DIR') || resolve(__dirname, '../../storage/snapshots'),
  );

  // Email (M5.2): Brevo everywhere but tests, which keep emails in memory (EmailModule).
  const brevoKey = str(raw, 'BREVO_API_KEY');
  const emailFrom = str(raw, 'EMAIL_FROM');
  if (nodeEnv !== 'test') {
    if (brevoKey === '') {
      errors.push('BREVO_API_KEY is missing (Brevo → SMTP & API → API keys, starts with xkeysib-)');
    }
    if (emailFrom === '') {
      errors.push('EMAIL_FROM is missing (the sender address verified in Brevo → Senders)');
    } else if (!EMAIL_PATTERN.test(emailFrom)) {
      errors.push(`EMAIL_FROM must be an email address, got "${emailFrom}"`);
    }
  }
  const rateLimits = str(raw, 'RATE_LIMITS') || 'on';
  if (rateLimits !== 'on' && rateLimits !== 'off') {
    errors.push(`RATE_LIMITS must be on or off, got "${rateLimits}"`);
  }
  if (isProduction && rateLimits === 'off') {
    errors.push('RATE_LIMITS=off is for tests only');
  }

  const ownerEmail = str(raw, 'OWNER_EMAIL').toLowerCase();
  if (ownerEmail === '') {
    if (nodeEnv !== 'test') errors.push('OWNER_EMAIL is required (the owner admin account)');
  } else if (!EMAIL_PATTERN.test(ownerEmail)) {
    errors.push(`OWNER_EMAIL must be an email address, got "${ownerEmail}"`);
  }

  const proxyPath = str(raw, 'WEB_PROXY_PATH').replace(/\/+$/, '');
  if (proxyPath !== '' && !/^(\/[\w-]+)+$/.test(proxyPath)) {
    errors.push(`WEB_PROXY_PATH must be a path such as /api, got "${proxyPath}"`);
  }
  const cronSecret = str(raw, 'CRON_SECRET');
  if (cronSecret !== '' && cronSecret.length < MIN_SECRET_LENGTH) {
    errors.push(`CRON_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  const proxySecret = str(raw, 'PROXY_SECRET');
  if (proxySecret !== '' && proxySecret.length < MIN_SECRET_LENGTH) {
    errors.push(`PROXY_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }

  if (isProduction) {
    errors.push(
      ...productionErrors(raw, {
        mongoUri,
        webOrigin: str(raw, 'WEB_ORIGIN'),
        secrets: {
          JWT_ACCESS_SECRET: str(raw, 'JWT_ACCESS_SECRET'),
          JWT_REFRESH_SECRET: str(raw, 'JWT_REFRESH_SECRET'),
          CRON_SECRET: cronSecret,
          PROXY_SECRET: proxySecret,
        },
        brevoKey,
        proxyPath,
      }),
    );
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment:\n  - ${errors.join('\n  - ')}`);
  }

  return {
    NODE_ENV: nodeEnv,
    MONGODB_URI: mongoUri,
    PORT: port,
    WEB_ORIGIN: webOrigin,
    JWT_ACCESS_SECRET: accessSecret,
    JWT_REFRESH_SECRET: refreshSecret,
    JWT_ACCESS_TTL_SECONDS: accessTtl,
    REFRESH_TOKEN_TTL_DAYS: refreshTtlDays,
    PAYMENT_PROVIDER: provider as PaymentProviderName,
    STRIPE_SECRET_KEY: stripeKey,
    STRIPE_WEBHOOK_SECRET: stripeWebhookSecret,
    BLOB_READ_WRITE_TOKEN: blobToken,
    SNAPSHOT_DIR: snapshotDir,
    BREVO_API_KEY: brevoKey,
    EMAIL_FROM: emailFrom,
    RATE_LIMITS_ENABLED: rateLimits !== 'off',
    OWNER_EMAIL: ownerEmail,
    WEB_PROXY_PATH: proxyPath,
    PROXY_SECRET: proxySecret,
    CRON_SECRET: cronSecret,
  };
}
