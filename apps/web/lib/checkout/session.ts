// What the builder hands to /checkout, and what /checkout hands to the payment screen, kept in
// sessionStorage (the bouquet itself is already there, builder-store.ts). Survives a reload and a
// trip to the login page; gone when the tab closes.
import type { CheckoutResponse } from '@bloom-builder/shared';

const CHECKOUT_KEY = 'bb_checkout';
const PAYMENT_KEY = 'bb_payment';

export interface CheckoutDraft {
  /** 800×800 WebP (or PNG) data URL of the bouquet (lib/builder/snapshot.ts). */
  snapshot: string;
  /** Set when the bouquet was ordered straight from a preset ("order this bouquet"). */
  sourcePresetId?: string;
}

/**
 * The order just checked out from this tab: its page celebrates and empties the builder once it is
 * paid. The QR itself comes with the order (GET /me/orders/:id, M7.1).
 */
export type PendingPayment = Pick<CheckoutResponse, 'orderId' | 'provider'>;

function read<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the flow still works within this page.
  }
}

export const checkoutSession = {
  draft: () => read<CheckoutDraft>(CHECKOUT_KEY),
  setDraft: (draft: CheckoutDraft | null) => write(CHECKOUT_KEY, draft),
  payment: (orderId: string) => {
    const p = read<PendingPayment>(PAYMENT_KEY);
    return p && p.orderId === orderId ? p : null;
  },
  setPayment: (payment: PendingPayment | null) => write(PAYMENT_KEY, payment),
};
