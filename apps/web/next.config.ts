import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const PAGE_EXTENSIONS = ['tsx', 'ts', 'jsx', 'js'];

/**
 * `page.dev.tsx` files (e.g. /[locale]/dev/sounds) are pages under `next dev` only: in a production
 * build they are not routes (404) and their code is not bundled.
 */
export function pageExtensionsFor(phase: string): string[] {
  return phase === PHASE_DEVELOPMENT_SERVER ? ['dev.tsx', ...PAGE_EXTENSIONS] : PAGE_EXTENSIONS;
}

/**
 * Versioned models (`/models/flower_rose.v1.glb`, M6.5) never change under the same name — a new
 * model gets a new version — so browsers may keep them for a year without asking again.
 */
export const VERSIONED_MODEL_SOURCE = String.raw`/models/:file([^/]+\.v\d+\.glb)`;

const nextConfig: NextConfig = {
  transpilePackages: ['@bloom-builder/shared'],
  // `pnpm check:dev-pages` builds into its own folder so a running `next dev` keeps `.next`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // `pnpm dev:lan` (scripts/dev-lan.mjs): let a phone on the Wi-Fi load the dev assets and HMR.
  allowedDevOrigins: process.env.DEV_ALLOWED_ORIGINS?.split(',').filter(Boolean),
  // Orders moved into "my account" (M4.3): old links (the success page, e-mails, bookmarks) keep
  // working, with or without the locale prefix; the query string is kept.
  async headers() {
    return [
      {
        source: VERSIONED_MODEL_SOURCE,
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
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

export default function config(phase: string): NextConfig {
  return withNextIntl({ ...nextConfig, pageExtensions: pageExtensionsFor(phase) });
}
