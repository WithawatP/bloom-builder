import { routes } from '@/lib/routes';

/**
 * Main shop navigation; labels live under `Nav.<key>` in messages. Orders are in "my account"
 * (the account menu and its tabs, M4.3), not here.
 */
export const NAV_ITEMS = [
  { key: 'builder', href: routes.builder },
  { key: 'presets', href: routes.presets },
] as const;
