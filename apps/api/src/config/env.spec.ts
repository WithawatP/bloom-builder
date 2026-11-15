import { validateEnv } from './env';

describe('validateEnv', () => {
  const uri = 'mongodb://localhost:27017/bloom_builder?replicaSet=rs0';

  it('applies defaults for PORT and WEB_ORIGIN', () => {
    expect(validateEnv({ MONGODB_URI: uri })).toEqual({
      MONGODB_URI: uri,
      PORT: 4000,
      WEB_ORIGIN: 'http://localhost:3000',
    });
  });

  it('accepts Atlas SRV URIs and explicit values', () => {
    expect(
      validateEnv({
        MONGODB_URI: 'mongodb+srv://user:pw@cluster0.example.net/bloom',
        PORT: '8080',
        WEB_ORIGIN: 'https://bloom.example.com',
      }),
    ).toMatchObject({ PORT: 8080, WEB_ORIGIN: 'https://bloom.example.com' });
  });

  it('rejects a missing MONGODB_URI', () => {
    expect(() => validateEnv({})).toThrow(/MONGODB_URI/);
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ MONGODB_URI: uri, PORT: 'abc' })).toThrow(/PORT/);
  });
});
