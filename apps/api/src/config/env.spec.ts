import { DEV_JWT_ACCESS_SECRET, DEV_JWT_REFRESH_SECRET, validateEnv, webOrigins } from './env';

describe('webOrigins', () => {
  it('reads one origin or a comma-separated list (pnpm dev:lan)', () => {
    expect(webOrigins('http://localhost:3000')).toEqual(['http://localhost:3000']);
    expect(webOrigins(' http://localhost:3000, http://192.168.1.20:3000/ ,')).toEqual([
      'http://localhost:3000',
      'http://192.168.1.20:3000',
    ]);
  });
});

describe('validateEnv', () => {
  const uri =
    'mongodb+srv://user:pass@cluster0.example.mongodb.net/bloom-builder-dev?retryWrites=true';
  const accessSecret = 'a'.repeat(32);
  const refreshSecret = 'r'.repeat(32);

  it('applies defaults outside production', () => {
    expect(validateEnv({ MONGODB_URI: uri })).toEqual({
      NODE_ENV: 'development',
      MONGODB_URI: uri,
      PORT: 4000,
      WEB_ORIGIN: 'http://localhost:3000',
      JWT_ACCESS_SECRET: DEV_JWT_ACCESS_SECRET,
      JWT_REFRESH_SECRET: DEV_JWT_REFRESH_SECRET,
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      PAYMENT_PROVIDER: 'mock',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      BLOB_READ_WRITE_TOKEN: '',
      API_PUBLIC_URL: 'http://localhost:4000',
      SNAPSHOT_DIR: expect.stringMatching(/storage[\\/]snapshots$/),
    });
  });

  describe('payments and snapshots', () => {
    const prod = {
      MONGODB_URI: uri,
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: accessSecret,
      JWT_REFRESH_SECRET: refreshSecret,
    };
    const stripe = {
      PAYMENT_PROVIDER: 'stripe',
      STRIPE_SECRET_KEY: 'sk_test_abc123',
      STRIPE_WEBHOOK_SECRET: 'whsec_abc123',
    };

    it('treats the .env.example placeholders as unset', () => {
      expect(
        validateEnv({
          MONGODB_URI: uri,
          STRIPE_SECRET_KEY: 'sk_test_',
          STRIPE_WEBHOOK_SECRET: 'whsec_',
        }),
      ).toMatchObject({
        PAYMENT_PROVIDER: 'mock',
        STRIPE_SECRET_KEY: '',
        STRIPE_WEBHOOK_SECRET: '',
      });
    });

    it('needs both Stripe keys for PAYMENT_PROVIDER=stripe', () => {
      expect(validateEnv({ MONGODB_URI: uri, ...stripe })).toMatchObject(stripe);
      expect(() =>
        validateEnv({ MONGODB_URI: uri, ...stripe, STRIPE_WEBHOOK_SECRET: 'whsec_' }),
      ).toThrow(/STRIPE_WEBHOOK_SECRET/);
      expect(() => validateEnv({ MONGODB_URI: uri, ...stripe, STRIPE_SECRET_KEY: '' })).toThrow(
        /STRIPE_SECRET_KEY/,
      );
      expect(() => validateEnv({ MONGODB_URI: uri, PAYMENT_PROVIDER: 'paypal' })).toThrow(
        /PAYMENT_PROVIDER/,
      );
    });

    it('allows neither the mock provider nor local snapshots in production', () => {
      const blob = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret456' };
      expect(() => validateEnv({ ...prod, ...blob })).toThrow(/PAYMENT_PROVIDER=mock/);
      expect(() => validateEnv({ ...prod, ...stripe })).toThrow(
        /BLOB_READ_WRITE_TOKEN is required/,
      );
      expect(validateEnv({ ...prod, ...stripe, ...blob })).toMatchObject(blob);
    });

    it('checks the BLOB_READ_WRITE_TOKEN format and trims API_PUBLIC_URL', () => {
      expect(() => validateEnv({ MONGODB_URI: uri, BLOB_READ_WRITE_TOKEN: 'abc' })).toThrow(
        /BLOB_READ_WRITE_TOKEN/,
      );
      expect(
        validateEnv({ MONGODB_URI: uri, API_PUBLIC_URL: 'https://api.example.com/' })
          .API_PUBLIC_URL,
      ).toBe('https://api.example.com');
    });
  });

  it('accepts Atlas SRV URIs and explicit values', () => {
    expect(
      validateEnv({
        MONGODB_URI: 'mongodb+srv://user:pw@cluster0.example.net/bloom',
        PORT: '8080',
        WEB_ORIGIN: 'https://bloom.example.com',
        JWT_ACCESS_TTL_SECONDS: '600',
      }),
    ).toMatchObject({
      PORT: 8080,
      WEB_ORIGIN: 'https://bloom.example.com',
      JWT_ACCESS_TTL_SECONDS: 600,
    });
  });

  it('rejects a missing MONGODB_URI', () => {
    expect(() => validateEnv({})).toThrow(/MONGODB_URI/);
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ MONGODB_URI: uri, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires JWT secrets in production', () => {
    expect(() => validateEnv({ MONGODB_URI: uri, NODE_ENV: 'production' })).toThrow(
      /JWT_ACCESS_SECRET is required/,
    );
    expect(
      validateEnv({
        MONGODB_URI: uri,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: accessSecret,
        JWT_REFRESH_SECRET: refreshSecret,
        PAYMENT_PROVIDER: 'stripe',
        STRIPE_SECRET_KEY: 'sk_test_abc123',
        STRIPE_WEBHOOK_SECRET: 'whsec_abc123',
        BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret456',
      }).JWT_ACCESS_SECRET,
    ).toBe(accessSecret);
  });

  it('rejects short or identical secrets', () => {
    expect(() => validateEnv({ MONGODB_URI: uri, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /at least 32/,
    );
    expect(() =>
      validateEnv({
        MONGODB_URI: uri,
        JWT_ACCESS_SECRET: accessSecret,
        JWT_REFRESH_SECRET: accessSecret,
      }),
    ).toThrow(/must differ/);
  });
});
