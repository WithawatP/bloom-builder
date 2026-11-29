import createMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { apiProxyTarget } from './lib/api-proxy';

const intl = createMiddleware(routing);

// Next 16 renamed middleware.ts → proxy.ts. Forwards /api/* to the api (production, lib/api-proxy.ts)
// and redirects `/` to the user's locale.
export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/api' || request.nextUrl.pathname.startsWith('/api/')) {
    const target = apiProxyTarget(request.nextUrl, request.headers, {
      API_ORIGIN: process.env.API_ORIGIN,
      PROXY_SECRET: process.env.PROXY_SECRET,
    });
    if (!target) return new NextResponse(null, { status: 404 });
    return NextResponse.rewrite(target.url, { request: { headers: target.headers } });
  }
  return intl(request);
}

export const config = {
  // /api/* (the api proxy), and every page except Next internals and files with an extension.
  matcher: ['/api/:path*', '/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
