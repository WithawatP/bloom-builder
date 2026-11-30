import { refreshCookieOptions } from './refresh-cookie';

describe('refreshCookieOptions', () => {
  it('is first-party behind the web proxy in production: Secure, Lax, under the proxy path', () => {
    expect(refreshCookieOptions({ NODE_ENV: 'production', WEB_PROXY_PATH: '/api' })).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/auth',
    });
  });

  it('needs SameSite=None when production calls the api on another site directly', () => {
    expect(refreshCookieOptions({ NODE_ENV: 'production', WEB_PROXY_PATH: '' })).toMatchObject({
      secure: true,
      sameSite: 'none',
      path: '/auth',
    });
  });

  it('works over plain http locally', () => {
    expect(refreshCookieOptions({ NODE_ENV: 'development', WEB_PROXY_PATH: '' })).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/auth',
    });
  });
});
