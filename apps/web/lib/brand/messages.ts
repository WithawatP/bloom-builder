import { BRAND_NAME } from '@bloom-builder/shared';

/** The placeholder messages use for the shop name (`"{page} · {brand}"`). */
export const BRAND_PLACEHOLDER = '{brand}';

type MessageTree = { [key: string]: string | MessageTree };

/**
 * Fills `{brand}` in every message with BRAND_NAME (M5.4). The translation files name the shop
 * only through this variable, so it is filled once here (i18n/request.ts) instead of at every
 * `t()` call; changing the name is a one-line change in packages/shared.
 */
export function withBrand<T extends object>(messages: T): T {
  const fill = (node: string | MessageTree): string | MessageTree =>
    typeof node === 'string'
      ? node.replaceAll(BRAND_PLACEHOLDER, BRAND_NAME)
      : Object.fromEntries(Object.entries(node).map(([key, value]) => [key, fill(value)]));
  return fill(messages as MessageTree) as T;
}
