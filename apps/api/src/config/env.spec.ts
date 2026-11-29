import {
  databaseNameOf,
  DEV_JWT_ACCESS_SECRET,
  DEV_JWT_REFRESH_SECRET,
  validateEnv,
  webOrigins,
} from './env';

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
  // Required outside tests: the owner and the Brevo sender.
  const required = {
    OWNER_EMAIL: 'owner@example.com',
    BREVO_API_KEY: 'xkeysib-abc',
    EMAIL_FROM: 'bloom.builder.shop@gmail.com',
  };
  const accessSecret = 'a'.repeat(32);
  const prodUri = uri.replace('bloom-builder-dev', 'bloom-builder-prod');
  // Random-looking stand-ins (production refuses repeated characters and placeholders).
  const random = (seed: string) =>
    Array.from(
      { length: 48 },
      (_, i) => 'Ab3Cd5Ef7Gh9JkLmNpQrStUvWxYz-_'[(i * 7 + seed.charCodeAt(i % seed.length)) % 30],
    ).join('');
  /** Everything production needs (M7, docs/DEPLOY.md). */
  const production = {
    ...required,
    NODE_ENV: 'production',
    MONGODB_URI: prodUri,
    WEB_ORIGIN: 'https://manydokk.vercel.app',
    WEB_PROXY_PATH: '/api',
    JWT_ACCESS_SECRET: random('access'),
    JWT_REFRESH_SECRET: random('refresh'),
    CRON_SECRET: random('cron'),
    PROXY_SECRET: random('proxy'),
    PAYMENT_PROVIDER: 'stripe',
    STRIPE_SECRET_KEY: 'sk_test_abc123',
    STRIPE_WEBHOOK_SECRET: 'whsec_abc123',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret456',
  };

  it('applies defaults outside production', () => {
    expect(validateEnv({ ...required, MONGODB_URI: uri })).toEqual({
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
      SNAPSHOT_DIR: expect.stringMatching(/storage[\\/]snapshots$/),
      BREVO_API_KEY: 'xkeysib-abc',
      EMAIL_FROM: 'bloom.builder.shop@gmail.com',
      RATE_LIMITS_ENABLED: true,
      OWNER_EMAIL: 'owner@example.com',
      WEB_PROXY_PATH: '',
      PROXY_SECRET: '',
      CRON_SECRET: '',
    });
  });

  describe('web proxy (M7)', () => {
    it('reads the proxy path without a trailing slash and checks the secret length', () => {
      const base = { ...required, MONGODB_URI: uri };
      expect(validateEnv({ ...base, WEB_PROXY_PATH: '/api/' }).WEB_PROXY_PATH).toBe('/api');
      expect(() => validateEnv({ ...base, WEB_PROXY_PATH: 'api' })).toThrow(/WEB_PROXY_PATH/);
      expect(() => validateEnv({ ...base, PROXY_SECRET: 'short' })).toThrow(
        /PROXY_SECRET must be at least 32/,
      );
    });
  });

  it('needs OWNER_EMAIL outside tests, lowercased', () => {
    const { OWNER_EMAIL: _owner, ...rest } = required;
    expect(() => validateEnv({ ...rest, MONGODB_URI: uri })).toThrow(/OWNER_EMAIL is required/);
    expect(() => validateEnv({ ...rest, MONGODB_URI: uri, OWNER_EMAIL: 'owner' })).toThrow(
      /OWNER_EMAIL/,
    );
    expect(
      validateEnv({ ...rest, MONGODB_URI: uri, OWNER_EMAIL: ' Owner@Example.com ' }).OWNER_EMAIL,
    ).toBe('owner@example.com');
  });

  it('tests need neither the owner nor Brevo (emails stay in memory)', () => {
    expect(validateEnv({ MONGODB_URI: uri, NODE_ENV: 'test' })).toMatchObject({
      OWNER_EMAIL: '',
      BREVO_API_KEY: '',
      EMAIL_FROM: '',
    });
  });

  describe('email and rate limits (M5.2)', () => {
    it('refuses to start without the Brevo key or sender outside tests, naming what is missing', () => {
      for (const nodeEnv of ['development', 'production']) {
        const env = { ...required, MONGODB_URI: uri, NODE_ENV: nodeEnv };
        expect(() => validateEnv({ ...env, BREVO_API_KEY: '' })).toThrow(
          /BREVO_API_KEY is missing/,
        );
        expect(() => validateEnv({ ...env, EMAIL_FROM: '' })).toThrow(/EMAIL_FROM is missing/);
      }
      expect(() => validateEnv({ ...required, MONGODB_URI: uri, EMAIL_FROM: 'gmail' })).toThrow(
        /EMAIL_FROM must be an email address/,
      );
    });

    it('allows RATE_LIMITS=off outside production only', () => {
      const prod = production;
      expect(validateEnv(prod).RATE_LIMITS_ENABLED).toBe(true);
      expect(() => validateEnv({ ...prod, RATE_LIMITS: 'off' })).toThrow(/RATE_LIMITS/);
      expect(
        validateEnv({ ...required, MONGODB_URI: uri, RATE_LIMITS: 'off' }).RATE_LIMITS_ENABLED,
      ).toBe(false);
    });
  });

  describe('payments and snapshots', () => {
    const {
      PAYMENT_PROVIDER: _p,
      STRIPE_SECRET_KEY: _k,
      STRIPE_WEBHOOK_SECRET: _w,
      BLOB_READ_WRITE_TOKEN: _b,
      ...prod
    } = production;
    const stripe = {
      PAYMENT_PROVIDER: 'stripe',
      STRIPE_SECRET_KEY: 'sk_test_abc123',
      STRIPE_WEBHOOK_SECRET: 'whsec_abc123',
    };

    it('treats the .env.example placeholders as unset', () => {
      expect(
        validateEnv({
          ...required,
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
      expect(validateEnv({ ...required, MONGODB_URI: uri, ...stripe })).toMatchObject(stripe);
      expect(() =>
        validateEnv({ ...required, MONGODB_URI: uri, ...stripe, STRIPE_WEBHOOK_SECRET: 'whsec_' }),
      ).toThrow(/STRIPE_WEBHOOK_SECRET/);
      expect(() =>
        validateEnv({ ...required, MONGODB_URI: uri, ...stripe, STRIPE_SECRET_KEY: '' }),
      ).toThrow(/STRIPE_SECRET_KEY/);
      expect(() =>
        validateEnv({ ...required, MONGODB_URI: uri, PAYMENT_PROVIDER: 'paypal' }),
      ).toThrow(/PAYMENT_PROVIDER/);
    });

    it('allows neither the mock provider nor local snapshots in production', () => {
      const blob = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret456' };
      expect(() => validateEnv({ ...prod, ...blob })).toThrow(/PAYMENT_PROVIDER=mock/);
      expect(() => validateEnv({ ...prod, ...stripe })).toThrow(
        /BLOB_READ_WRITE_TOKEN is required/,
      );
      expect(validateEnv({ ...prod, ...stripe, ...blob })).toMatchObject(blob);
    });

    it('checks the BLOB_READ_WRITE_TOKEN format', () => {
      expect(() =>
        validateEnv({ ...required, MONGODB_URI: uri, BLOB_READ_WRITE_TOKEN: 'abc' }),
      ).toThrow(/BLOB_READ_WRITE_TOKEN/);
    });
  });

  it('accepts Atlas SRV URIs and explicit values', () => {
    expect(
      validateEnv({
        ...required,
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
    expect(() => validateEnv({ ...required, MONGODB_URI: uri, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires JWT secrets in production', () => {
    const { JWT_ACCESS_SECRET: _a, ...withoutAccess } = production;
    expect(() => validateEnv(withoutAccess)).toThrow(/JWT_ACCESS_SECRET is required/);
    expect(validateEnv(production).JWT_ACCESS_SECRET).toBe(production.JWT_ACCESS_SECRET);
  });

  describe('production (M7)', () => {
    const without = (...keys: (keyof typeof production)[]) =>
      Object.fromEntries(Object.entries(production).filter(([k]) => !keys.includes(k as never)));

    it('accepts the complete production environment', () => {
      expect(validateEnv(production)).toMatchObject({
        NODE_ENV: 'production',
        WEB_PROXY_PATH: '/api',
        CRON_SECRET: production.CRON_SECRET,
        PROXY_SECRET: production.PROXY_SECRET,
        PAYMENT_PROVIDER: 'stripe',
      });
    });

    it('names every missing value at once', () => {
      const keys = [
        'CRON_SECRET',
        'PROXY_SECRET',
        'WEB_PROXY_PATH',
        'WEB_ORIGIN',
        'BLOB_READ_WRITE_TOKEN',
        'BREVO_API_KEY',
        'EMAIL_FROM',
        'OWNER_EMAIL',
        'JWT_REFRESH_SECRET',
      ] as const;
      let message = '';
      try {
        validateEnv(without(...keys));
      } catch (err) {
        message = (err as Error).message;
      }
      for (const key of keys) expect(message).toContain(key);
    });

    it('still refuses the mock payment provider and RATE_LIMITS=off', () => {
      expect(() => validateEnv({ ...production, PAYMENT_PROVIDER: 'mock' })).toThrow(
        /PAYMENT_PROVIDER=mock/,
      );
      expect(() => validateEnv(without('PAYMENT_PROVIDER'))).toThrow(/PAYMENT_PROVIDER=mock/);
      expect(() => validateEnv({ ...production, RATE_LIMITS: 'off' })).toThrow(/RATE_LIMITS/);
    });

    it('refuses short, development, placeholder or repeated JWT secrets', () => {
      const cases: [string, RegExp][] = [
        ['short-but-random-Xy7', /at least 32/],
        [DEV_JWT_ACCESS_SECRET, /development or placeholder/],
        ['change-me-to-something-long-and-random-1234', /development or placeholder/],
        ['a'.repeat(48), /does not look random/],
        ['abcabcabcabcabcabcabcabcabcabcabcabc', /does not look random/],
      ];
      for (const [value, error] of cases) {
        expect(() => validateEnv({ ...production, JWT_ACCESS_SECRET: value })).toThrow(error);
      }
      expect(() =>
        validateEnv({ ...production, JWT_REFRESH_SECRET: DEV_JWT_REFRESH_SECRET }),
      ).toThrow(/JWT_REFRESH_SECRET is a development/);
    });

    it('refuses the same secret for two purposes', () => {
      expect(() => validateEnv({ ...production, PROXY_SECRET: production.CRON_SECRET })).toThrow(
        /CRON_SECRET and PROXY_SECRET must differ/,
      );
      expect(() =>
        validateEnv({ ...production, CRON_SECRET: production.JWT_ACCESS_SECRET }),
      ).toThrow(/JWT_ACCESS_SECRET and CRON_SECRET must differ/);
    });

    it('needs the production database and https origins', () => {
      expect(() => validateEnv({ ...production, MONGODB_URI: uri })).toThrow(
        /production database \(ending in -prod\), got "bloom-builder-dev"/,
      );
      expect(() => validateEnv({ ...production, WEB_ORIGIN: 'http://localhost:3000' })).toThrow(
        /https:\/\/ origins/,
      );
    });

    it('checks the Brevo key format', () => {
      expect(() => validateEnv({ ...production, BREVO_API_KEY: 'abc' })).toThrow(/xkeysib-/);
    });

    it('needs NODEJS_HELPERS=0 on Vercel (raw body for the Stripe webhook)', () => {
      expect(() => validateEnv({ ...production, VERCEL: '1' })).toThrow(/NODEJS_HELPERS=0/);
      expect(validateEnv({ ...production, VERCEL: '1', NODEJS_HELPERS: '0' })).toBeTruthy();
    });
  });

  it('reads the database name of a URI', () => {
    expect(databaseNameOf(prodUri)).toBe('bloom-builder-prod');
    expect(databaseNameOf('mongodb://localhost:27017/shop')).toBe('shop');
    expect(databaseNameOf('mongodb+srv://u:p@c.example.net/?retryWrites=true')).toBe('');
  });

  it('rejects short or identical secrets', () => {
    expect(() =>
      validateEnv({ ...required, MONGODB_URI: uri, JWT_ACCESS_SECRET: 'short' }),
    ).toThrow(/at least 32/);
    expect(() =>
      validateEnv({
        ...required,
        MONGODB_URI: uri,
        JWT_ACCESS_SECRET: accessSecret,
        JWT_REFRESH_SECRET: accessSecret,
      }),
    ).toThrow(/must differ/);
  });
});
