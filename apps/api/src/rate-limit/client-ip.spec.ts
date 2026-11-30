import type { NextFunction, Request, Response } from 'express';
import { secretsMatch } from '../common/secrets';
import { clientIp, proxyClientIp } from './client-ip';

const SECRET = 's'.repeat(40);

function fakeRequest(headers: Record<string, string>, ip = '76.76.21.21'): Request {
  return {
    ip,
    socket: { remoteAddress: ip },
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
}

function through(secret: string, req: Request): Request {
  const next = jest.fn() as NextFunction;
  proxyClientIp(secret)(req, {} as Response, next);
  expect(next).toHaveBeenCalled();
  return req;
}

describe('clientIp behind the web proxy (M7)', () => {
  it('uses the IP the proxy names when it sends the shared secret', () => {
    const req = fakeRequest({ 'x-bb-client-ip': '203.0.113.7', 'x-bb-proxy-secret': SECRET });
    expect(clientIp(through(SECRET, req))).toBe('203.0.113.7');
  });

  it('ignores the header with a wrong or missing secret, or when PROXY_SECRET is unset', () => {
    const forged = { 'x-bb-client-ip': '203.0.113.7', 'x-bb-proxy-secret': 'guess' };
    expect(clientIp(through(SECRET, fakeRequest(forged)))).toBe('76.76.21.21');
    expect(clientIp(through(SECRET, fakeRequest({ 'x-bb-client-ip': '1.2.3.4' })))).toBe(
      '76.76.21.21',
    );
    const withSecret = { 'x-bb-client-ip': '203.0.113.7', 'x-bb-proxy-secret': SECRET };
    expect(clientIp(through('', fakeRequest(withSecret)))).toBe('76.76.21.21');
  });

  it('strips the IPv4-mapped prefix', () => {
    expect(clientIp(fakeRequest({}, '::ffff:10.0.0.5'))).toBe('10.0.0.5');
  });

  it('compares secrets of any length', () => {
    expect(secretsMatch(SECRET, SECRET)).toBe(true);
    expect(secretsMatch('short', SECRET)).toBe(false);
  });
});
