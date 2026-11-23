'use client';

import type { CatalogResponse, Locale, LocalizedText, Preset } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { presetToBouquet } from '@/lib/builder/presets';
import { useBuilderStore } from '@/stores/builder-store';

/** Names the api reported for flowers/options that left the catalog. */
function knownNames(preset: Preset): Map<string, LocalizedText> {
  const names = new Map<string, LocalizedText>();
  for (const f of preset.availability.soldOutFlowers) if (f.name) names.set(f.flowerId, f.name);
  for (const o of [preset.availability.paper, preset.availability.ribbon]) {
    if (o?.name) names.set(o.optionId, o.name);
  }
  return names;
}

/**
 * Load a preset into the builder (SPEC §6): asks first when the bouquet in progress is not empty,
 * then puts the stems in their slots (sold-out / short ones left out) with the paper and ribbon
 * (the default ones when discontinued) as one undo step, and says what was left out or replaced.
 */
export function usePresetLoader(catalog: CatalogResponse): {
  /** `then` runs once the preset is in the builder (e.g. "order this bouquet"). */
  request: (preset: Preset, then?: () => void) => void;
  dialog: ReactNode;
} {
  const t = useTranslations('Presets');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const loadBouquet = useBuilderStore((s) => s.loadBouquet);
  const [pending, setPending] = useState<{ preset: Preset; then?: () => void } | null>(null);

  const apply = useCallback(
    (preset: Preset) => {
      const loaded = presetToBouquet(preset, catalog, knownNames(preset));
      loadBouquet(loaded);
      const name = (text: LocalizedText | null, unknown: string) => text?.[locale] ?? unknown;
      toast(t('loaded', { name: preset.name }), { tone: 'success' });
      if (loaded.skipped.length > 0) {
        const names = loaded.skipped
          .map((s) => `${name(s.name, t('unknownFlower'))}${s.count > 1 ? ` ×${s.count}` : ''}`)
          .join(', ');
        toast(t('skipped', { names }), { tone: 'error' });
      }
      for (const [key, replaced] of [
        ['paperReplaced', loaded.paperReplaced],
        ['ribbonReplaced', loaded.ribbonReplaced],
      ] as const) {
        if (!replaced) continue;
        toast(
          t(key, {
            from: name(replaced.from, t('unknownOption')),
            to: name(replaced.to?.name ?? null, '—'),
          }),
          { tone: 'error' },
        );
      }
    },
    [catalog, loadBouquet, locale, t, toast],
  );

  const request = useCallback(
    (preset: Preset, then?: () => void) => {
      if (useBuilderStore.getState().stems.length === 0) {
        apply(preset);
        then?.();
      } else setPending({ preset, then });
    },
    [apply],
  );

  const dialog = (
    <Modal
      open={pending !== null}
      onClose={() => setPending(null)}
      title={pending ? t('loadTitle', { name: pending.preset.name }) : ''}
      description={t('loadBody')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setPending(null)}>
            {tCommon('cancel')}
          </Button>
          <Button
            onClick={() => {
              if (pending) {
                apply(pending.preset);
                pending.then?.();
              }
              setPending(null);
            }}
          >
            {t('loadConfirm')}
          </Button>
        </>
      }
    />
  );

  return { request, dialog };
}
