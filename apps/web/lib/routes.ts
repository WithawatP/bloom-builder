// Customer routes (docs/SPEC.md §8), without the locale prefix.
export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  /** (M5.2) Email links: "check your email", the confirmation link, forgot / reset password. */
  checkEmail: '/check-email',
  verifyEmail: '/verify-email',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  /** (M5.2) Back-office invitation link. */
  invite: '/invite',
  builder: '/builder',
  /** Order history, a tab of "my account" (M4.3; /orders redirects here, next.config.ts). */
  orders: '/account/orders',
  checkout: '/checkout',
  account: '/account',
  profile: '/account/profile',
  addresses: '/account/addresses',
  presets: '/account/presets',
  /** Back office (M5). */
  admin: '/admin',
} as const;

/** Back office pages (M5, docs/SPEC.md §8), without the locale prefix. */
export const adminRoutes = {
  dashboard: '/admin',
  orders: '/admin/orders',
  flowers: '/admin/flowers',
  options: '/admin/options',
  customers: '/admin/customers',
  presets: '/admin/presets',
  delivery: '/admin/delivery',
  /** (M5.2) Admins and invitations. */
  team: '/admin/team',
} as const;

export const adminOrderPath = (id: string) => `${adminRoutes.orders}/${id}`;
export const adminOrderPrintPath = (id: string) => `${adminRoutes.orders}/${id}/print`;
export const adminFlowerPath = (id: string) => `${adminRoutes.flowers}/${id}`;
export const adminCustomerPath = (id: string) => `${adminRoutes.customers}/${id}`;

/** /account/orders/:id — order detail, and the payment / result screen right after checkout. */
export function orderPath(id: string): string {
  return `${routes.orders}/${id}`;
}

/** True when `pathname` is `href` or a page under it. */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
