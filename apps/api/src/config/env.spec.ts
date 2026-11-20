import { DEV_JWT_ACCESS_SECRET, DEV_JWT_REFRESH_SECRET, validateEnv } from './env';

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
