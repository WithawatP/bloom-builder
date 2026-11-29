'use client';

import {
  type CatalogFlower,
  type CatalogResponse,
  type Locale,
  MAX_STEMS_PER_BOUQUET,
  type Preset,
} from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { type CardDropTarget, planCardDrop } from '@/lib/builder/card-drop';
import { previewPrice } from '@/lib/builder/price';
import { heroBouquet, heroToPreset, isHeroKey } from '@/lib/hero/bouquets';
import { useLayoutMode } from '@/lib/builder/use-layout-mode';
import { useSession } from '@/lib/auth/use-session';
import { useCatalog } from '@/lib/queries/catalog';
import { usePresets } from '@/lib/queries/presets';
import { playSound } from '@/lib/sound/engine';
import { usePathname, useRouter } from '@/i18n/navigation';
import { rehydrateBouquet, useBouquetRestored, useBuilderStore } from '@/stores/builder-store';
import { isGuestAction, type ScreenPoint, useBuilderUiStore } from '@/stores/builder-ui-store';
import { BuilderHeader } from './BuilderHeader';
import { GuestGate } from './GuestGate';
import { CategoryRail } from './CategoryRail';
import { OptionPanel } from './OptionPanel';
import { usePresetLoader } from './presets/usePresetLoader';
import { useStartOrder } from './useStartOrder';
import { SceneSkeleton, SceneSlot } from './SceneSlot';
import { ArrangeAnnouncer, SlotPicker } from './SlotPicker';
import { StemCounter } from './StemCounter';
import { ToolButtons } from './ToolButtons';
import { TotalBar } from './TotalBar';
import { useCardDrag } from './useCardDrag';

/**
 * The /builder page (docs/SPEC.md §6, DESIGN.md §9, Figma builder frames). Open to guests (M5.1):
 * everything works except saving, ordering and the Preset tab, which open the sign-in sheet.
 */
export function BuilderView() {
  const t = useTranslations('Builder');
  const { data: catalog, isPending, isError, refetch, isRefetching } = useCatalog();
  const syncCatalog = useBuilderStore((s) => s.syncCatalog);
  // The bouquet in progress is kept in sessionStorage: restore it, then match it to the catalog.
  const restored = useBouquetRestored();

  useEffect(() => {
    if (catalog && restored) syncCatalog(catalog);
  }, [catalog, restored, syncCatalog]);

  let content;
  if (catalog && restored) {
    content = <Workspace catalog={catalog} />;
  } else if (isPending || !restored) {
    content = (
      <div
        role="status"
        aria-label={t('loading')}
        className="grid min-h-0 flex-1 place-items-center"
      >
        <SceneSkeleton
          // Still loading after a while (LOADING_STUCK_MS): ask for the catalog again and restore
          // the bouquet again, rather than make the visitor leave the page and come back.
          onRetry={() => {
            void refetch();
            if (!restored) void rehydrateBouquet();
          }}
        />
      </div>
    );
  } else if (isError) {
    content = (
      <div className="grid flex-1 place-items-center">
        <EmptyState
          message={t('loadError')}
          action={
            <Button variant="secondary" loading={isRefetching} onClick={() => void refetch()}>
              {t('retry')}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background desk:h-dvh">
      <BuilderHeader />
      {content}
      <GuestGate />
    </div>
  );
}

function Workspace({ catalog }: { catalog: CatalogResponse }) {
  const t = useTranslations('Builder');
  const tPresets = useTranslations('Presets');
  const locale = useLocale() as Locale;
  const toast = useToast();

  const stems = useBuilderStore((s) => s.stems);
  const paperId = useBuilderStore((s) => s.paperId);
  const ribbonId = useBuilderStore((s) => s.ribbonId);
  const addStem = useBuilderStore((s) => s.addStem);
  const replaceStem = useBuilderStore((s) => s.replaceStem);
  const removeStem = useBuilderStore((s) => s.removeStem);
  const undo = useBuilderStore((s) => s.undo);
  const setPaper = useBuilderStore((s) => s.setPaper);
  const setRibbon = useBuilderStore((s) => s.setRibbon);

  const category = useBuilderUiStore((s) => s.category);
  const selectedStemId = useBuilderUiStore((s) => s.selectedStemId);
  const selectStem = useBuilderUiStore((s) => s.selectStem);
  const setSpawnOrigin = useBuilderUiStore((s) => s.setSpawnOrigin);
  const shake = useBuilderUiStore((s) => s.shake);
  const setCategory = useBuilderUiStore((s) => s.setCategory);
  const openGuestGate = useBuilderUiStore((s) => s.openGuestGate);
  const setSaveRequested = useBuilderUiStore((s) => s.setSaveRequested);
  const { status } = useSession();
  const layout = useLayoutMode();
  const loader = usePresetLoader(catalog);
  const order = useStartOrder(catalog);
  const { request: requestPreset } = loader;
  const { start: startOrder } = order;
  /** "Order this bouquet": load the preset (skipped stems are reported as usual), then check out. */
  const orderPreset = useCallback(
    (preset: Preset) =>
      requestPreset(preset, () => void startOrder({ sourcePresetId: preset.id, settleMs: 600 })),
    [requestPreset, startOrder],
  );

  // /builder?preset=:id (from /account/presets): load it once the presets are here, then drop
  // the parameter so a reload does not load it again. `&order=1` ("order this bouquet") then goes
  // on to checkout. /builder?hero=<key> (home page, "continue from this bouquet") loads that hero
  // bouquet the same way.
  const presets = usePresets();
  const router = useRouter();
  const pathname = usePathname();
  const handledParam = useRef<string | null>(null);
  const tHome = useTranslations('Home');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const heroParam = params.get('hero');
    if (heroParam && handledParam.current !== `hero:${heroParam}`) {
      handledParam.current = `hero:${heroParam}`;
      router.replace(pathname);
      if (isHeroKey(heroParam)) {
        requestPreset(
          heroToPreset(heroBouquet(heroParam), catalog, tHome(`bouquets.${heroParam}`)),
        );
      }
      return;
    }
    const presetParam = params.get('preset');
    if (!presetParam || handledParam.current === presetParam || !presets.data) return;
    handledParam.current = presetParam;
    const preset = presets.data.find((p) => p.id === presetParam);
    router.replace(pathname);
    if (!preset) toast(tPresets('notFound'), { tone: 'error' });
    else if (params.get('order') === '1') orderPreset(preset);
    else requestPreset(preset);
  }, [presets.data, requestPreset, orderPreset, toast, router, pathname, tPresets, catalog, tHome]);

  // Back from signing in (M5.1): /builder?resume=save|order|presets carries on what the guest
  // pressed — the bouquet came back from sessionStorage. Waits for the session; a guest who
  // arrives with it (a stale link) just gets the builder.
  const handledResume = useRef(false);
  useEffect(() => {
    if (handledResume.current || status === 'loading') return;
    const resume = new URLSearchParams(window.location.search).get('resume');
    if (!isGuestAction(resume)) return;
    handledResume.current = true;
    router.replace(pathname);
    if (status !== 'authenticated') return;
    if (resume === 'order') void startOrder({ settleMs: 800 });
    else if (resume === 'save') setSaveRequested(true);
    else setCategory('presets');
  }, [status, router, pathname, startOrder, setSaveRequested, setCategory]);

  /** Order: a guest is asked to sign in first (with a bouquet to order). */
  const onOrder = useCallback(() => {
    if (status === 'anonymous') openGuestGate('order');
    else if (status === 'authenticated') void startOrder();
  }, [status, openGuestGate, startOrder]);

  const flowersById = useMemo(
    () => new Map(catalog.flowers.map((flower) => [flower.id, flower])),
    [catalog.flowers],
  );
  const stemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const stem of stems) counts.set(stem.flowerId, (counts.get(stem.flowerId) ?? 0) + 1);
    return counts;
  }, [stems]);
  const price = previewPrice({
    stems,
    flowersById,
    paper: catalog.papers.find((p) => p.id === paperId),
    ribbon: catalog.ribbons.find((r) => r.id === ribbonId),
  });

  /** Says why a stem could not go in (the same for a click and a drop). */
  const explainBlocked = useCallback(
    (flower: CatalogFlower, reason: 'bouquet_full' | 'not_enough_stock' | 'sold_out') => {
      const name = flower.name[locale];
      if (reason === 'bouquet_full') {
        shake();
        toast(t('toast.bouquetFull', { max: MAX_STEMS_PER_BOUQUET }));
      } else if (reason === 'not_enough_stock') {
        toast(t('toast.notEnoughStock', { name, count: flower.sellableStock }));
      } else {
        toast(t('toast.soldOut', { name }));
      }
    },
    [locale, shake, toast, t],
  );

  const onAddFlower = useCallback(
    (flower: CatalogFlower, event: MouseEvent<HTMLButtonElement>) => {
      const result = addStem(flower);
      if (result.ok) {
        playSound('chime');
        const rect = event.currentTarget.getBoundingClientRect();
        setSpawnOrigin(result.stem.id, {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
      } else {
        explainBlocked(flower, result.reason);
      }
    },
    [addStem, setSpawnOrigin, explainBlocked],
  );

  // Desktop: drag a card onto the bouquet (M4.3). The new stem flies in from where it was let go.
  const [tileShake, setTileShake] = useState<{ flowerId: string; nonce: number } | null>(null);
  const onDropFlower = useCallback(
    (flower: CatalogFlower, target: CardDropTarget | null, point: ScreenPoint) => {
      const plan = planCardDrop(stems, flower, target);
      if (plan.kind === 'cancel') return;
      if (plan.kind === 'blocked') {
        // The card that cannot go in shakes too.
        setTileShake((s) => ({ flowerId: flower.id, nonce: (s?.nonce ?? 0) + 1 }));
        explainBlocked(flower, plan.reason);
        return;
      }
      const result =
        plan.kind === 'add' ? addStem(flower, plan.slot) : replaceStem(plan.stemId, flower);
      if (result.ok) {
        playSound('chime');
        setSpawnOrigin(result.stem.id, point);
      } else explainBlocked(flower, result.reason);
    },
    [stems, addStem, replaceStem, setSpawnOrigin, explainBlocked],
  );
  const cardDrag = useCardDrag({ enabled: layout === 'desktop', onDrop: onDropFlower });

  const removeSelected = useCallback(() => {
    if (!selectedStemId) return;
    const stem = stems.find((s) => s.id === selectedStemId);
    selectStem(null);
    if (!stem) return;
    removeStem(stem.id);
    const flower = flowersById.get(stem.flowerId);
    if (flower) toast(t('toast.removed', { name: flower.name[locale] }));
  }, [flowersById, locale, removeStem, selectStem, selectedStemId, stems, t, toast]);

  // Keyboard: Delete/Backspace removes the selected stem, Esc clears it, Ctrl/⌘+Z undoes.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedStemId) {
        event.preventDefault();
        removeSelected();
      } else if (event.key === 'Escape' && selectedStemId) {
        selectStem(null);
      } else if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        undo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [removeSelected, selectStem, selectedStemId, undo]);

  const summary =
    stems.length === 0
      ? t('bouquetEmpty')
      : t('bouquetSummary', {
          items: [...stemCounts]
            .map(([id, n]) => `${flowersById.get(id)?.name[locale] ?? ''} ×${n}`)
            .join(', '),
        });

  return (
    <div
      id="builder-main"
      tabIndex={-1}
      className={[
        'grid min-h-0 flex-1 outline-none',
        // Mobile layout (phones and portrait iPads, layout-mode.ts): categories → scene (≥ 40% of
        // the height) → bottom sheet with the card carousel → total bar, centred.
        "grid-cols-1 grid-rows-[auto_minmax(40dvh,1fr)_auto_auto] [grid-template-areas:'rail'_'stage'_'panel'_'total']",
        // Desktop (≥ 1024px landscape, the `desk:` variant): rail | scene | tools | panel (≤ 480px),
        // total bar bottom-right.
        "desk:grid-cols-[auto_minmax(380px,1fr)_auto_minmax(0,480px)] desk:grid-rows-[minmax(0,1fr)_auto] desk:gap-x-5 desk:px-8 desk:xl:gap-x-8 desk:xl:px-11 desk:pt-2 desk:pb-8 desk:[grid-template-areas:'rail_stage_tools_panel'_'rail_stage_tools_total']",
      ].join(' ')}
    >
      <CategoryRail className="px-6 pt-1.5 pb-2.5 [grid-area:rail] short:pt-0 short:pb-0.5 md:pt-2 md:pb-1 desk:px-0 desk:pt-4" />

      <section
        aria-label={t('scene.label')}
        className="relative flex min-h-0 flex-col [grid-area:stage]"
      >
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            <SceneSlot catalog={catalog} />
          </div>
          {layout !== 'desktop' && (
            // One overlay row over the scene: counter on the left, tools on the right, centred on
            // the same line at any size. Only the buttons take pointer events, so the empty space
            // still drags/rotates the scene.
            <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-4 md:px-6">
              <StemCounter variant="compact" />
              <ToolButtons onRemoveSelected={removeSelected} className="pointer-events-auto" />
            </div>
          )}
        </div>
        {layout === 'desktop' && (
          <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
            <StemCounter variant="dots" />
          </div>
        )}
        {/* Below the canvas (not over it), so it can never cover the pedestal. */}
        <p className="hidden pt-1 pb-2 text-center text-xs text-muted md:block">
          {t(layout === 'desktop' ? 'dragHintDesktop' : 'dragHint')}
        </p>
        <p className="sr-only">{summary}</p>
        <SlotPicker flowersById={flowersById} />
        <ArrangeAnnouncer flowersById={flowersById} />
      </section>

      {layout === 'desktop' && (
        <ToolButtons
          onRemoveSelected={removeSelected}
          className="z-10 self-center [grid-area:tools]"
        />
      )}

      <div className="rounded-t-sheet bg-cloud-2 px-[18px] pt-2 shadow-sheet [grid-area:panel] md:px-6 md:pt-5 md:short:pt-3.5 desk:self-start desk:rounded-panel desk:px-[26px] desk:pt-6 desk:pb-7 desk:float-tray">
        <OptionPanel
          category={category}
          catalog={catalog}
          stemCounts={stemCounts}
          paperId={paperId}
          ribbonId={ribbonId}
          onAddFlower={onAddFlower}
          flowerDrag={
            layout === 'desktop'
              ? {
                  onPressStart: cardDrag.start,
                  isDragClick: cardDrag.consumeClick,
                  shake: tileShake,
                }
              : undefined
          }
          onSelectPaper={(option) => setPaper(option.id)}
          onSelectRibbon={(option) => setRibbon(option.id)}
          onOpenPreset={loader.request}
          onOrderPreset={orderPreset}
        />
        {loader.dialog}
        {cardDrag.ghost}
      </div>

      <div className="flex justify-center bg-cloud-2 px-[18px] pb-[max(8px,env(safe-area-inset-bottom))] [grid-area:total] md:px-6 md:pb-[max(12px,env(safe-area-inset-bottom))] md:short:pb-[max(6px,env(safe-area-inset-bottom))] desk:justify-end desk:self-end desk:bg-transparent desk:p-0 desk:pt-2">
        <TotalBar
          stemCount={stems.length}
          totalSatang={price?.totalSatang ?? null}
          onOrder={onOrder}
          // Phones show no reason line under the bar (M4.4): pressing it says why instead.
          onUnavailable={layout === 'desktop' ? undefined : () => toast(t('needStem'))}
          busy={order.starting}
        />
      </div>
    </div>
  );
}
