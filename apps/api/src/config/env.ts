// Environment validation. Stripe / Cloudinary variables become required in M4.

export type NodeEnv = 'development' | 'test' | 'production';

export interface Env {
  NODE_ENV: NodeEnv;
  MONGODB_URI: string;
  PORT: number;
  WEB_ORIGIN: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  /** Access token lifetime. */
  JWT_ACCESS_TTL_SECONDS: number;
  /** Refresh token / session lifetime; extended on every refresh. */
  REFRESH_TOKEN_TTL_DAYS: number;
}

const MIN_SECRET_LENGTH = 32;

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
  };
}
