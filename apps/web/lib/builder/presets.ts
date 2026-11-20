// Loading a saved bouquet (preset) into the builder (docs/SPEC.md §6 "Preset"). Pure, so the
// rules are unit-tested; the store applies the result as one undo step.
//
// - Each stem keeps its saved slot. Stems of a flower that is sold out, no longer sold, or short
//   (more stems saved than are left) are skipped — the first ones by slot are kept.
// - A paper/ribbon that is no longer sold is replaced by the first one on sale (the builder's
//   default), and the change is reported.
// Filler greenery is never in a preset: the scene derives it from the stems.
import type {
  CatalogOption,
  CatalogResponse,
  LocalizedText,
  PresetStem,
} from '@bloom-builder/shared';
import type { SlotIndex } from './slots';

export interface PresetLike {
  stems: readonly PresetStem[];
  paperId: string;
  ribbonId: string;
}

export interface SkippedFlower {
  flowerId: string;
  /** null when the flower is no longer in the catalog at all. */
  name: LocalizedText | null;
  /** Stems of it left out. */
  count: number;
}

export interface LoadedBouquet {
  stems: { flowerId: string; slot: SlotIndex }[];
  paperId: string | null;
  ribbonId: string | null;
  skipped: SkippedFlower[];
  /** The discontinued paper/ribbon replaced by the default, by name (null when not replaced). */
  paperReplaced: { from: LocalizedText | null; to: CatalogOption | null } | null;
  ribbonReplaced: { from: LocalizedText | null; to: CatalogOption | null } | null;
}

export function presetToBouquet(
  preset: PresetLike,
  catalog: Pick<CatalogResponse, 'flowers' | 'papers' | 'ribbons'>,
  /** Names of flowers/options that left the catalog, when the caller knows them (api status). */
  knownNames: ReadonlyMap<string, LocalizedText> = new Map(),
): LoadedBouquet {
  const flowers = new Map(catalog.flowers.map((f) => [f.id, f]));
  const used = new Map<string, number>();
  const stems: LoadedBouquet['stems'] = [];
  const skippedCounts = new Map<string, number>();

  for (const stem of [...preset.stems].sort((a, b) => a.slot - b.slot)) {
    const flower = flowers.get(stem.flowerId);
    const taken = used.get(stem.flowerId) ?? 0;
    if (flower && !flower.soldOut && taken < flower.sellableStock) {
      used.set(stem.flowerId, taken + 1);
      stems.push({ flowerId: stem.flowerId, slot: stem.slot });
    } else {
      skippedCounts.set(stem.flowerId, (skippedCounts.get(stem.flowerId) ?? 0) + 1);
    }
  }
  const skipped = [...skippedCounts].map(([flowerId, count]) => ({
    flowerId,
    name: flowers.get(flowerId)?.name ?? knownNames.get(flowerId) ?? null,
    count,
  }));

  const pick = (options: readonly CatalogOption[], id: string) => {
    const found = options.find((o) => o.id === id);
    if (found) return { id: found.id, replaced: null };
    const fallback = options[0] ?? null;
    return {
      id: fallback?.id ?? null,
      replaced: { from: knownNames.get(id) ?? null, to: fallback },
    };
  };
  const paper = pick(catalog.papers, preset.paperId);
  const ribbon = pick(catalog.ribbons, preset.ribbonId);

  return {
    stems,
    paperId: paper.id,
    ribbonId: ribbon.id,
    skipped,
    paperReplaced: paper.replaced,
    ribbonReplaced: ribbon.replaced,
  };
}

/** The first "ช่อของฉัน n" / "My bouquet n" not taken yet (n from 1). */
export function nextPresetName(existing: readonly string[], format: (n: number) => string): string {
  const taken = new Set(existing.map((name) => name.trim()));
  for (let n = 1; ; n++) {
    const name = format(n);
    if (!taken.has(name)) return name;
  }
}
