'use client';

import { MAX_PRESETS_PER_USER } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { ApiRequestError } from '@/lib/api';
import { useSession } from '@/lib/auth/use-session';
import { nextPresetName } from '@/lib/builder/presets';
import { burstPetals } from '@/lib/motion/petals';
import { playSound } from '@/lib/sound/engine';
import { useErrorText } from '@/lib/errors';
import { useCreatePreset, usePresets } from '@/lib/queries/presets';
import { cn } from '@/lib/cn';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BookmarkIcon } from '../icons';
import { PresetNameModal } from './PresetNameModal';

/**
 * Save button with the "n/5" count on it (SPEC §6; M4.1 merged the separate "Preset n/5" chip into
 * the button on desktop too). Save names the bouquet in a
 * modal ("ช่อของฉัน n" by default) and stores it; with all presets used it opens the Presets tab
 * instead, to delete or overwrite one. A guest (M5.1) gets the sign-in sheet; back from signing in
 * (`?resume=save`) the dialog opens by itself — the bouquet waits in sessionStorage (builder-store).
 */
export function SavePresetControl({ className }: { className?: string }) {
  const t = useTranslations('Presets');
  const toast = useToast();
  const errorText = useErrorText();
  const { status } = useSession();
  const presets = usePresets();
  const create = useCreatePreset();
  const setCategory = useBuilderUiStore((s) => s.setCategory);
  const openGuestGate = useBuilderUiStore((s) => s.openGuestGate);
  const saveRequested = useBuilderUiStore((s) => s.saveRequested);
  const setSaveRequested = useBuilderUiStore((s) => s.setSaveRequested);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countId = useId();

  const count = presets.data?.length ?? 0;
  const full = count >= MAX_PRESETS_PER_USER;
  const defaultName = nextPresetName(
    (presets.data ?? []).map((p) => p.name),
    (n) => t('defaultName', { n }),
  );

  function manage() {
    setCategory('presets');
    toast(t('full', { max: MAX_PRESETS_PER_USER }));
  }

  function onClick() {
    if (status === 'anonymous') return openGuestGate('save');
    if (status !== 'authenticated') return;
    if (full) return manage();
    if (useBuilderStore.getState().stems.length === 0) {
      toast(t('needStem'), { tone: 'error' });
      return;
    }
    setError(null);
    setOpen(true);
  }

  // Back from signing in with Save pending (M5.1): once the preset count is known, the dialog
  // opens by itself — or, with every preset used / an empty bouquet, the same answer as a press.
  const stemCount = useBuilderStore((s) => s.stems.length);
  const resumeReady = saveRequested && status === 'authenticated' && presets.isSuccess;
  const resumeOpen = resumeReady && !full && stemCount > 0;
  useEffect(() => {
    if (!resumeReady || resumeOpen) return;
    setSaveRequested(false);
    if (full) manage();
    else toast(t('needStem'), { tone: 'error' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per request
  }, [resumeReady, resumeOpen]);

  function close() {
    setOpen(false);
    setSaveRequested(false);
  }

  async function save(name: string) {
    const { stems, paperId, ribbonId } = useBuilderStore.getState();
    if (!paperId || !ribbonId) return;
    try {
      await create.mutateAsync({
        name,
        stems: stems.map((s) => ({ flowerId: s.flowerId, slot: s.slot })),
        paperId,
        ribbonId,
      });
      close();
      toast(t('saved', { name }), { tone: 'success' });
      // A little celebration over the scene (M5.4): petals (none under reduced motion) with the
      // flower chime — the celebration sound is kept for starting, ordering and paying.
      playSound('chime');
      burstPetals();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'PRESET_LIMIT') {
        close();
        manage();
        return;
      }
      setError(errorText(err));
    }
  }

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <button
        type="button"
        onClick={onClick}
        aria-label={full ? t('manageLabel', { max: MAX_PRESETS_PER_USER }) : t('saveLabel')}
        aria-describedby={status === 'authenticated' ? countId : undefined}
        data-testid="preset-save"
        className="inline-flex h-11 min-w-11 items-center justify-center gap-2 relative rounded-full bg-cloud px-3 text-sm font-medium text-ink depth pressable hover:-translate-y-px active:translate-y-px md:px-4"
      >
        <BookmarkIcon className="size-[18px]" />
        {/* Phones (M5.4): icon only, so the page title still fits beside the speaker button; the
            button's aria-label says what it does. */}
        <span className="max-md:hidden">{t('save')}</span>
        {/* The count rides on the button (one control on every screen size); guests have none. */}
        {status === 'authenticated' && (
          <>
            <span aria-hidden className="text-xs text-muted tabular-nums">
              {count}/{MAX_PRESETS_PER_USER}
            </span>
            <span id={countId} className="sr-only">
              {t('chipLabel', { count, max: MAX_PRESETS_PER_USER })}
            </span>
          </>
        )}
        {/* While the session loads, a browser that signed in before keeps the count's room, so
            the header does not shift when it appears (#7, lib/auth/session-hint.ts). */}
        {status === 'loading' && (
          <span
            aria-hidden
            className="invisible hidden text-xs tabular-nums [html[data-session]_&]:inline"
          >
            0/{MAX_PRESETS_PER_USER}
          </span>
        )}
      </button>
      <PresetNameModal
        open={open || resumeOpen}
        title={t('saveTitle')}
        description={t('saveDescription', { max: MAX_PRESETS_PER_USER })}
        initialName={defaultName}
        submitLabel={t('save')}
        pending={create.isPending}
        error={error}
        onSubmit={(name) => void save(name)}
        onClose={close}
      />
    </div>
  );
}
