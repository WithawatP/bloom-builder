// Environment validation.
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
  /**
   * M5.2: `log` (default; prints the email and keeps it in memory for tests, never in production)
   * or `brevo` (Brevo transactional API; required in production).
   */
  EMAIL_PROVIDER: EmailProviderName;
  /** Brevo API key (`xkeysib-…`); '' with the log provider. */
  BREVO_API_KEY: string;
  /** Sender address — verified in Brevo (a Gmail address works without an own domain). */
  EMAIL_FROM: string;
  /** Sender name shown in the inbox. */
  EMAIL_FROM_NAME: string;
  /** Abuse limits (RATE_LIMITS in shared). `false` only outside production (tests, Playwright). */
  RATE_LIMITS_ENABLED: boolean;
  /**
   * The owner's email, lowercase: that account is always an active, confirmed admin (OwnerService).
   * Required outside tests; '' only with NODE_ENV=test.
   */
  OWNER_EMAIL: string;
}

export type EmailProviderName = 'log' | 'brevo';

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

export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  const nodeEnvRaw = str(raw, 'NODE_ENV') || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnvRaw)) {
    errors.push(`NODE_ENV must be development, test or production, got "${nodeEnvRaw}"`);
  }
  const nodeEnv = nodeEnvRaw as NodeEnv;
  const isProduction = nodeEnv === 'production';

  const mongoUri = str(raw, 'MONGODB_URI');
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    errors.push('MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string');
  }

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

  // Email (M5.2).
  const emailProvider = str(raw, 'EMAIL_PROVIDER') || 'log';
  if (emailProvider !== 'log' && emailProvider !== 'brevo') {
    errors.push(`EMAIL_PROVIDER must be brevo or log, got "${emailProvider}"`);
  }
  const brevoKey = str(raw, 'BREVO_API_KEY');
  const emailFrom = str(raw, 'EMAIL_FROM');
  if (emailProvider === 'brevo') {
    if (brevoKey === '') errors.push('EMAIL_PROVIDER=brevo needs BREVO_API_KEY');
    if (!EMAIL_PATTERN.test(emailFrom)) {
      errors.push('EMAIL_PROVIDER=brevo needs EMAIL_FROM (the sender verified in Brevo)');
    }
  }
  if (isProduction && emailProvider !== 'brevo') {
    errors.push('EMAIL_PROVIDER=log is for development only; use brevo in production');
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
    EMAIL_PROVIDER: emailProvider as EmailProviderName,
    BREVO_API_KEY: brevoKey,
    EMAIL_FROM: emailFrom || 'no-reply@bloom-builder.local',
    EMAIL_FROM_NAME: str(raw, 'EMAIL_FROM_NAME') || 'Bloom Builder',
    RATE_LIMITS_ENABLED: rateLimits !== 'off',
    OWNER_EMAIL: ownerEmail,
  };
}
