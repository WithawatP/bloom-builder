// Stripe.js, loaded on demand. The only place in the web that touches @stripe/stripe-js
// (stripe.test.ts fails otherwise): the package's main entry injects the js.stripe.com script as a
// side effect of being imported, so this file imports nothing from it at module level except
// types, and pulls in the side-effect-free `pure` entry only when `loadStripeJs()` is called —
// which only the payment screen of an order whose provider is `stripe` does (PaymentPanel.tsx).
// Home, builder, checkout and mock-provider orders never request js.stripe.com.
import type { Stripe } from '@stripe/stripe-js';
import type * as StripePure from '@stripe/stripe-js/pure';

type PureModule = typeof StripePure;

/** Stripe.js could not be loaded (no publishable key, blocked or offline script). */
export class StripeLoadError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'StripeLoadError';
  }
}

/**
 * A loader that injects Stripe.js on its first call and shares the result with later calls. A
 * failed load is forgotten, so calling again retries (the payment screen's "try again").
 */
export function createStripeLoader(
  publishableKey: string,
  importPure: () => Promise<PureModule>,
): () => Promise<Stripe> {
  let pending: Promise<Stripe> | null = null;
  const load = async (): Promise<Stripe> => {
    if (!publishableKey) throw new StripeLoadError('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set');
    let stripe: Stripe | null;
    try {
      const { loadStripe } = await importPure();
      stripe = await loadStripe(publishableKey);
    } catch (cause) {
      throw new StripeLoadError('Stripe.js failed to load', { cause });
    }
    if (!stripe) throw new StripeLoadError('Stripe.js is not available here');
    return stripe;
  };
  return () =>
    (pending ??= load().catch((error: unknown) => {
      pending = null;
      throw error;
    }));
}

/** Stripe.js for this app's publishable key. Call it only on a Stripe order's payment screen. */
export const loadStripeJs = createStripeLoader(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
  () => import('@stripe/stripe-js/pure'),
);
