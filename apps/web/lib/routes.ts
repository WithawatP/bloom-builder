// Customer routes (docs/SPEC.md §8), without the locale prefix.
export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  builder: '/builder',
  orders: '/orders',
  account: '/account',
  profile: '/account/profile',
  addresses: '/account/addresses',
  presets: '/account/presets',
} as const;

/** True when `pathname` is `href` or a page under it. */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
