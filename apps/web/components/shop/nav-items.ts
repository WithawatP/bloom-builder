import { routes } from '@/lib/routes';

/** Main shop navigation; labels live under `Nav.<key>` in messages. */
export const NAV_ITEMS = [
  { key: 'builder', href: routes.builder },
  { key: 'presets', href: routes.presets },
  { key: 'orders', href: routes.orders },
] as const;
