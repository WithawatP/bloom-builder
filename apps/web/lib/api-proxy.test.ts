import { apiProxyTarget, PROXY_CLIENT_IP_HEADER, PROXY_SECRET_HEADER } from './api-proxy';

const env = { API_ORIGIN: 'https://api.example.com/', PROXY_SECRET: 's'.repeat(40) };
const page = (path: string) => new URL(`https://shop.example.com${path}`);

describe('apiProxyTarget', () => {
  it('forwards /api/* to the api origin without the prefix, keeping the query', () => {
    const target = apiProxyTarget(page('/api/me/orders?page=2'), new Headers(), env);
    expect(target?.url.toString()).toBe('https://api.example.com/me/orders?page=2');
    expect(apiProxyTarget(page('/api'), new Headers(), env)?.url.toString()).toBe(
      'https://api.example.com/',
    );
  });

  it('does nothing without API_ORIGIN (development) or outside /api', () => {
    expect(apiProxyTarget(page('/api/auth/refresh'), new Headers(), {})).toBeNull();
    expect(apiProxyTarget(page('/apiary'), new Headers(), env)).toBeNull();
    expect(apiProxyTarget(page('/th/builder'), new Headers(), env)).toBeNull();
  });

  it('names the caller from x-forwarded-for, with the shared secret', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.7, 10.0.0.1',
      cookie: 'bb_refresh=abc',
    });
    const target = apiProxyTarget(page('/api/auth/refresh'), headers, env)!;
    expect(target.headers.get(PROXY_CLIENT_IP_HEADER)).toBe('203.0.113.7');
    expect(target.headers.get(PROXY_SECRET_HEADER)).toBe(env.PROXY_SECRET);
    expect(target.headers.get('cookie')).toBe('bb_refresh=abc');
  });

  it('does not send the web host name on to the api', () => {
    const headers = new Headers({ host: 'shop.example.com', origin: 'https://shop.example.com' });
    const target = apiProxyTarget(page('/api/auth/refresh'), headers, env)!;
    expect(target.headers.has('host')).toBe(false);
    // The Origin stays: the api picks the email link origin from it (WEB_ORIGIN).
    expect(target.headers.get('origin')).toBe('https://shop.example.com');
  });

  it('drops client-sent proxy headers, and sends none without PROXY_SECRET', () => {
    const forged = new Headers({
      'x-forwarded-for': '203.0.113.7',
      [PROXY_CLIENT_IP_HEADER]: '1.2.3.4',
      [PROXY_SECRET_HEADER]: 'guess',
    });
    const target = apiProxyTarget(page('/api/auth/login'), forged, {
      API_ORIGIN: env.API_ORIGIN,
    })!;
    expect(target.headers.has(PROXY_CLIENT_IP_HEADER)).toBe(false);
    expect(target.headers.has(PROXY_SECRET_HEADER)).toBe(false);
  });
});
