import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  transpilePackages: ['@bloom-builder/shared'],
  // `pnpm dev:lan` (scripts/dev-lan.mjs): let a phone on the Wi-Fi load the dev assets and HMR.
  allowedDevOrigins: process.env.DEV_ALLOWED_ORIGINS?.split(',').filter(Boolean),
  // Orders moved into "my account" (M4.3): old links (the success page, e-mails, bookmarks) keep
  // working, with or without the locale prefix; the query string is kept.
  async redirects() {
    return [
      { source: '/orders', destination: '/account/orders', permanent: true },
      { source: '/orders/:id', destination: '/account/orders/:id', permanent: true },
      { source: '/:locale(th|en)/orders', destination: '/:locale/account/orders', permanent: true },
      {
        source: '/:locale(th|en)/orders/:id',
        destination: '/:locale/account/orders/:id',
        permanent: true,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
