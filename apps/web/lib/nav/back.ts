// Mobile back button (M4.1): router.back() while there is an earlier page of this app in the tab's
// history, otherwise the page's parent. The app keeps its own small stack of visited paths in
// sessionStorage (the History API does not say whether the previous entry belongs to this site).
import { routes } from '@/lib/routes';

const KEY = 'bb_nav_stack';
const MAX = 50;

/**
 * Where ← goes when there is no in-app history: /checkout → /builder,
 * /account/orders/:id → /account/orders, /account/* → /builder …
 */
export function parentPath(pathname: string): string {
  if (pathname === routes.home) return routes.home;
  if (pathname.startsWith(`${routes.orders}/`)) return routes.orders;
  if (
    pathname === routes.checkout ||
    pathname === routes.orders ||
    pathname === routes.account ||
    pathname.startsWith(`${routes.account}/`)
  ) {
    return routes.builder;
  }
  return routes.home;
}

/**
 * The stack after visiting `path`: returning to the entry below the top counts as going back (pop),
 * the same path again (reload, query change) changes nothing, anything else is pushed.
 */
export function visit(stack: readonly string[], path: string): string[] {
  if (stack.at(-1) === path) return [...stack];
  if (stack.at(-2) === path) return stack.slice(0, -1);
  return [...stack, path].slice(-MAX);
}

function read(): string[] {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

export function recordVisit(path: string): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(visit(read(), path)));
  } catch {
    // Storage blocked: ← falls back to the parent page.
  }
}

/** True when the page before this one in the tab's history is a page of this app. */
export function hasInAppHistory(): boolean {
  return read().length > 1;
}

/** Drops the current page from the stack (before leaving it with router.replace). */
export function forgetCurrent(): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(read().slice(0, -1)));
  } catch {
    // ignore
  }
}
