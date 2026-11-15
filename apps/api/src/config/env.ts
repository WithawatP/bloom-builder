// Environment validation. M0 only needs the database and HTTP settings;
// auth / Stripe / Cloudinary variables become required in the milestones that use them.

export interface Env {
  MONGODB_URI: string;
  PORT: number;
  WEB_ORIGIN: string;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  const mongoUri = typeof raw.MONGODB_URI === 'string' ? raw.MONGODB_URI.trim() : '';
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    errors.push('MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string');
  }

  const portRaw = raw.PORT ?? '4000';
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    errors.push(`PORT must be an integer between 1 and 65535, got "${String(portRaw)}"`);
  }

  const webOrigin =
    typeof raw.WEB_ORIGIN === 'string' && raw.WEB_ORIGIN.trim() !== ''
      ? raw.WEB_ORIGIN.trim()
      : 'http://localhost:3000';

  if (errors.length > 0) {
    throw new Error(`Invalid environment:\n  - ${errors.join('\n  - ')}`);
  }

  return { MONGODB_URI: mongoUri, PORT: port, WEB_ORIGIN: webOrigin };
}
