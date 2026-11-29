import type { CatalogFlower, CatalogResponse } from '@bloom-builder/shared';
import { expect } from '@playwright/test';

// Which seed flower each stem-buying test arranges (#5). Tests run in parallel workers against
// one test database, so a test that checks a stock figure owns its flower outright; the others
// share the rest. Picked by slug, never by position in a filtered list: a flower dropping below a
// threshold must not move every other test onto someone else's flower. Playwright's api runs
// `restock` first (playwright.config.ts), so each seed flower starts every run with 30+ stems.
export const LANES = {
  /** checkout.spec "mock payment succeeds" and the delivery-zone test (same file, same worker). */
  checkoutPaid: { desktop: 'peony', mobile: 'tulip' },
  /** checkout.spec "mock payment fails": checks the stems come back. */
  checkoutFailed: { desktop: 'daisy', mobile: 'hydrangea' },
  /** admin.spec (desktop, serial): receiving a lot, cancelling an order. */
  admin: { desktop: 'rose-pink', mobile: 'rose-pink' },
  /** Every other test that buys or arranges stems but checks no stock figure. */
  shared: { desktop: 'rose-red', mobile: 'tulip-white' },
  sharedB: { desktop: 'rose-white', mobile: 'sunflower' },
  sharedC: { desktop: 'carnation', mobile: 'gypsophila' },
} as const satisfies Record<string, { desktop: string; mobile: string }>;

export type Lane = keyof typeof LANES;

export function laneSlug(lane: Lane, project: string): string {
  return LANES[lane][project === 'mobile' ? 'mobile' : 'desktop'];
}

/** The lane's flower in `catalog`, with enough stock for a two-stem order or two. */
export function laneFlower(catalog: CatalogResponse, lane: Lane, project: string): CatalogFlower {
  const slug = laneSlug(lane, project);
  const flower = catalog.flowers.find((f) => f.slug === slug);
  expect(flower, `seed flower ${slug} in the test database`).toBeDefined();
  expect(
    flower!.sellableStock,
    `${slug} in stock (restock runs before the suite)`,
  ).toBeGreaterThanOrEqual(4);
  return flower!;
}
