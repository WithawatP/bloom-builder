import { E2E_WEB_URL } from './e2e-env';

// `next dev` compiles each route the first time it is asked for. With several workers starting at
// once, those first compiles land together on a busy machine and the first tests time out (#5).
// Ask for every page once, one after another, before any test runs (the servers are up by now).
const PAGES = [
  '/th',
  '/en',
  '/en/builder',
  '/en/login',
  '/en/register',
  '/en/check-email',
  '/en/verify-email',
  '/en/forgot-password',
  '/en/reset-password',
  '/en/invite',
  '/en/checkout',
  '/en/account/profile',
  '/en/account/addresses',
  '/en/account/presets',
  '/en/account/orders',
  '/en/account/orders/000000000000000000000000',
  '/en/admin',
  '/en/admin/orders',
  '/en/admin/orders/000000000000000000000000',
  '/en/admin/customers',
  '/en/admin/customers/000000000000000000000000',
  '/en/admin/flowers',
  '/en/admin/flowers/000000000000000000000000',
  '/en/admin/options',
  '/en/admin/presets',
  '/en/admin/delivery',
  '/en/admin/team',
];

export default async function globalSetup(): Promise<void> {
  if (process.env.E2E_SKIP_WARMUP) return;
  const started = Date.now();
  for (const path of PAGES) {
    await fetch(`${E2E_WEB_URL}${path}`).catch(() => undefined);
  }
  console.log(`warmed ${PAGES.length} pages in ${Math.round((Date.now() - started) / 1000)} s`);
}
