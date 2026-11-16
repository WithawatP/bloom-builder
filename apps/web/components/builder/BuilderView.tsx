'use client';

import {
  type CatalogFlower,
  type CatalogResponse,
  type Locale,
  MAX_STEMS_PER_BOUQUET,
} from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type MouseEvent, useCallback, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { previewPrice } from '@/lib/builder/price';
import { useLayoutMode } from '@/lib/builder/use-layout-mode';
import { useCatalog } from '@/lib/queries/catalog';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { BuilderHeader } from './BuilderHeader';
import { CategoryRail } from './CategoryRail';
import { OptionPanel } from './OptionPanel';
import { SceneSkeleton, SceneSlot } from './SceneSlot';
import { ArrangeAnnouncer, SlotPicker } from './SlotPicker';
import { StemCounter } from './StemCounter';
import { ToolButtons } from './ToolButtons';
import { TotalBar } from './TotalBar';

/** The /builder page (docs/SPEC.md §6, DESIGN.md §9, Figma builder frames). */
export function BuilderView() {
  const t = useTranslations('Builder');
  const { data: catalog, isPending, isError, refetch, isRefetching } = useCatalog();
  const syncCatalog = useBuilderStore((s) => s.syncCatalog);

  useEffect(() => {
    if (catalog) syncCatalog(catalog);
  }, [catalog, syncCatalog]);

  let content;
  if (catalog) {
    content = <Workspace catalog={catalog} />;
  } else if (isPending) {
    content = (
      <div
        role="status"
        aria-label={t('loading')}
        className="grid min-h-0 flex-1 place-items-center"
      >
        <SceneSkeleton />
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
    </div>
  );
}

function Workspace({ catalog }: { catalog: CatalogResponse }) {
  const t = useTranslations('Builder');
  const locale = useLocale() as Locale;
  const toast = useToast();

  const stems = useBuilderStore((s) => s.stems);
  const paperId = useBuilderStore((s) => s.paperId);
  const ribbonId = useBuilderStore((s) => s.ribbonId);
  const addStem = useBuilderStore((s) => s.addStem);
  const removeStem = useBuilderStore((s) => s.removeStem);
  const undo = useBuilderStore((s) => s.undo);
  const setPaper = useBuilderStore((s) => s.setPaper);
  const setRibbon = useBuilderStore((s) => s.setRibbon);

  const category = useBuilderUiStore((s) => s.category);
  const selectedStemId = useBuilderUiStore((s) => s.selectedStemId);
  const selectStem = useBuilderUiStore((s) => s.selectStem);
  const setSpawnOrigin = useBuilderUiStore((s) => s.setSpawnOrigin);
  const shake = useBuilderUiStore((s) => s.shake);
  const layout = useLayoutMode();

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

  const onAddFlower = useCallback(
    (flower: CatalogFlower, event: MouseEvent<HTMLButtonElement>) => {
      const result = addStem(flower);
      const name = flower.name[locale];
      if (result.ok) {
        const rect = event.currentTarget.getBoundingClientRect();
        setSpawnOrigin(result.stem.id, {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
      } else if (result.reason === 'bouquet_full') {
        shake();
        toast(t('toast.bouquetFull', { max: MAX_STEMS_PER_BOUQUET }));
      } else if (result.reason === 'not_enough_stock') {
        toast(t('toast.notEnoughStock', { name, count: flower.sellableStock }));
      } else {
        toast(t('toast.soldOut', { name }));
      }
    },
    [addStem, locale, setSpawnOrigin, shake, toast, t],
  );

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
        // Phones: categories → scene (≥ 40% of the height) → bottom sheet with tiles + total.
        "grid-cols-1 grid-rows-[auto_minmax(40dvh,1fr)_auto_auto] [grid-template-areas:'rail'_'stage'_'panel'_'total']",
        // Tablets (portrait iPads too, layout-mode.ts): vertical rail, scene on top, panel below
        // with every card in a 4-column grid, total bar at its bottom right (DESIGN.md §9).
        "md:grid-cols-[auto_minmax(0,1fr)] md:grid-rows-[minmax(40dvh,1fr)_auto_auto] md:gap-x-6 md:pl-6 md:[grid-template-areas:'rail_stage'_'rail_panel'_'rail_total']",
        // Desktop (≥ 1024px landscape, the `desk:` variant): rail | scene | tools | panel (≤ 480px),
        // total bar bottom-right.
        "desk:grid-cols-[auto_minmax(380px,1fr)_auto_minmax(0,480px)] desk:grid-rows-[minmax(0,1fr)_auto] desk:gap-x-5 desk:px-8 desk:xl:gap-x-8 desk:xl:px-11 desk:pt-2 desk:pb-8 desk:[grid-template-areas:'rail_stage_tools_panel'_'rail_stage_tools_total']",
      ].join(' ')}
    >
      <CategoryRail className="px-6 pt-2 pb-1 [grid-area:rail] short:pt-1 short:pb-0 md:px-0 md:pt-4" />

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
        <p className="hidden pt-1 pb-2 text-center text-xs text-muted md:block">{t('dragHint')}</p>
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

      <div className="rounded-t-sheet bg-cloud-2 px-[18px] pt-5 shadow-sheet [grid-area:panel] short:pt-3.5 md:px-6 desk:self-start desk:rounded-panel desk:px-[26px] desk:pt-6 desk:pb-7 desk:float-tray">
        <OptionPanel
          category={category}
          catalog={catalog}
          stemCounts={stemCounts}
          paperId={paperId}
          ribbonId={ribbonId}
          onAddFlower={onAddFlower}
          onSelectPaper={(option) => setPaper(option.id)}
          onSelectRibbon={(option) => setRibbon(option.id)}
        />
      </div>

      <div className="flex justify-center bg-cloud-2 px-[18px] pb-[max(12px,env(safe-area-inset-bottom))] [grid-area:total] short:pb-[max(6px,env(safe-area-inset-bottom))] md:justify-end md:px-6 desk:self-end desk:bg-transparent desk:p-0 desk:pt-2">
        <TotalBar
          stemCount={stems.length}
          totalSatang={price?.totalSatang ?? null}
          onOrder={() => toast(t('orderSoon'))}
        />
      </div>
    </div>
  );
}
