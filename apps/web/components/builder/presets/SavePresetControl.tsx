'use client';

import { MAX_PRESETS_PER_USER } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiRequestError } from '@/lib/api';
import { useSession } from '@/lib/auth/use-session';
import { nextPresetName } from '@/lib/builder/presets';
import { useErrorText } from '@/lib/errors';
import { useCreatePreset, usePresets } from '@/lib/queries/presets';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/cn';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BookmarkIcon } from '../icons';
import { PresetNameModal } from './PresetNameModal';

/**
 * Save button with the "n/5" count on it (SPEC §6; M4.1 merged the separate "Preset n/5" chip into
 * the button on desktop too). Save names the bouquet in a
 * modal ("ช่อของฉัน n" by default) and stores it; with all presets used it opens the Presets tab
 * instead, to delete or overwrite one. Without a session (it expired) it goes to the login page
 * and back — the bouquet waits in sessionStorage (builder-store).
 */
export function SavePresetControl({ className }: { className?: string }) {
  const t = useTranslations('Presets');
  const toast = useToast();
  const errorText = useErrorText();
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useSession();
  const presets = usePresets();
  const create = useCreatePreset();
  const setCategory = useBuilderUiStore((s) => s.setCategory);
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
    if (status !== 'authenticated') {
      router.push({
        pathname: routes.login,
        query: { next: `${pathname}${window.location.search}` },
      });
      return;
    }
    if (full) return manage();
    if (useBuilderStore.getState().stems.length === 0) {
      toast(t('needStem'), { tone: 'error' });
      return;
    }
    setError(null);
    setOpen(true);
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
      setOpen(false);
      toast(t('saved', { name }), { tone: 'success' });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'PRESET_LIMIT') {
        setOpen(false);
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
        aria-describedby={countId}
        data-testid="preset-save"
        className="inline-flex h-11 items-center gap-2 rounded-full bg-cloud px-3.5 text-sm font-medium text-ink float-sm transition-[translate,box-shadow] hover:-translate-y-px hover:float-md active:translate-y-px md:px-4"
      >
        <BookmarkIcon className="size-[18px]" />
        <span>{t('save')}</span>
        {/* The count rides on the button (one control on every screen size). */}
        <span aria-hidden className="text-xs text-muted tabular-nums">
          {count}/{MAX_PRESETS_PER_USER}
        </span>
        <span id={countId} className="sr-only">
          {t('chipLabel', { count, max: MAX_PRESETS_PER_USER })}
        </span>
      </button>
      <PresetNameModal
        open={open}
        title={t('saveTitle')}
        description={t('saveDescription', { max: MAX_PRESETS_PER_USER })}
        initialName={defaultName}
        submitLabel={t('save')}
        pending={create.isPending}
        error={error}
        onSubmit={(name) => void save(name)}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
