import { type PendingBouquet, pendingBouquetSchema } from '@bloom-builder/shared';
import { BOUQUET_STORAGE_KEY } from '@/stores/builder-store';

// (M5.2) The guest's bouquet travels with the sign-up: the email link is usually opened in another
// tab or browser, where this tab's sessionStorage is not available. The api keeps it on the
// confirmation token and hands it back; the confirming tab writes it where the builder looks.

/** The bouquet in progress in this tab (the builder's sessionStorage), if any. */
export function readPendingBouquet(): PendingBouquet | undefined {
  try {
    const raw = window.sessionStorage.getItem(BOUQUET_STORAGE_KEY);
    if (!raw) return undefined;
    const state = (JSON.parse(raw) as { state?: unknown }).state as
      | {
          stems?: { flowerId: string; slot: number }[];
          paperId?: string | null;
          ribbonId?: string | null;
        }
      | undefined;
    const parsed = pendingBouquetSchema.safeParse({
      stems: (state?.stems ?? []).map(({ flowerId, slot }) => ({ flowerId, slot })),
      paperId: state?.paperId ?? null,
      ribbonId: state?.ribbonId ?? null,
    });
    if (!parsed.success || parsed.data.stems.length === 0) return undefined;
    return parsed.data;
  } catch {
    return undefined;
  }
}

/**
 * Puts a bouquet from the email link into this tab's sessionStorage (zustand persist format), so
 * the builder / checkout open with it. Leaves a bouquet already in progress here alone.
 */
export function restorePendingBouquet(bouquet: PendingBouquet | null): void {
  if (!bouquet || bouquet.stems.length === 0) return;
  try {
    if (readPendingBouquet()) return;
    const stems = bouquet.stems.map((stem) => ({
      id: crypto.randomUUID(),
      flowerId: stem.flowerId,
      slot: stem.slot,
    }));
    window.sessionStorage.setItem(
      BOUQUET_STORAGE_KEY,
      JSON.stringify({
        state: { stems, paperId: bouquet.paperId, ribbonId: bouquet.ribbonId },
        version: 0,
      }),
    );
  } catch {
    // Storage blocked: the account is confirmed anyway; the bouquet just starts empty.
  }
}

/** The invitation token inside a `?next=/invite?token=…` path (to confirm the email on login). */
export function inviteTokenFromNext(next: string | null): string | undefined {
  if (!next) return undefined;
  try {
    const url = new URL(next, 'http://local.invalid');
    return url.pathname === '/invite' ? (url.searchParams.get('token') ?? undefined) : undefined;
  } catch {
    return undefined;
  }
}
