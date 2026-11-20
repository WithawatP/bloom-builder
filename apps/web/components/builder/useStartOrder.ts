'use client';

import { type CatalogResponse, sceneColors, seedPalette } from '@bloom-builder/shared';
import { useCallback, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { captureBouquetSnapshot, nextFrames } from '@/lib/builder/snapshot';
import { checkoutSession } from '@/lib/checkout/session';
import { routes } from '@/lib/routes';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';

export interface StartOrderOptions {
  /** Ordered straight from a preset: sent to /checkout as `sourcePresetId`. */
  sourcePresetId?: string;
  /** Let freshly loaded stems finish appearing before the snapshot (ms). */
  settleMs?: number;
}

/**
 * The Order button (SPEC §6 Snapshot): clears the selection highlight, takes the 800×800 snapshot
 * from the standard front view, keeps it for /checkout (the bouquet is already in sessionStorage)
 * and goes there. Does nothing while the bouquet is empty.
 */
export function useStartOrder(catalog: CatalogResponse) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  const start = useCallback(
    async (options: StartOrderOptions = {}) => {
      if (useBuilderStore.getState().stems.length === 0) return;
      setStarting(true);
      useBuilderUiStore.getState().selectStem(null);
      if (options.settleMs) await new Promise((r) => setTimeout(r, options.settleMs));
      await nextFrames(2);
      const { stems, paperId } = useBuilderStore.getState();
      if (stems.length === 0) {
        setStarting(false);
        return;
      }
      const colors = new Map(catalog.flowers.map((f) => [f.id, f.colorHex]));
      const snapshot = captureBouquetSnapshot({
        stems: stems.map((s) => ({
          slot: s.slot,
          colorHex: colors.get(s.flowerId) ?? sceneColors.soldOut,
        })),
        paperHex:
          catalog.papers.find((p) => p.id === paperId)?.colorHex ?? seedPalette.papers.cream,
      });
      checkoutSession.setDraft({ snapshot, sourcePresetId: options.sourcePresetId });
      router.push(routes.checkout);
    },
    [catalog, router],
  );

  return { start, starting };
}
