import type { LocalizedText, PresetAvailability } from '@bloom-builder/shared';
import type { ChipDot } from '@/components/ui/Chip';

/**
 * A preset's state as short badges (issue #9): counts, never a list of names, so a card stays
 * inside a 320px screen. "4 stems discontinued" and "2 stems out of stock" are separate badges;
 * a discontinued paper/ribbon gets its own. The names go in the badge's tooltip only.
 */
export type PresetBadge =
  | { kind: 'ok' }
  | { kind: 'discontinued'; count: number; names: (LocalizedText | null)[] }
  | { kind: 'sold_out'; count: number; names: (LocalizedText | null)[] }
  | { kind: 'wrap'; which: 'paper' | 'ribbon' | 'both'; names: (LocalizedText | null)[] };

export const PRESET_BADGE_DOT: Record<PresetBadge['kind'], ChipDot> = {
  ok: 'olive',
  discontinued: 'danger',
  sold_out: 'salmon',
  wrap: 'salmon',
};

export function presetBadges(availability: PresetAvailability): PresetBadge[] {
  const badges: PresetBadge[] = [];
  const gone = availability.soldOutFlowers.filter((f) => f.reason === 'discontinued');
  const short = availability.soldOutFlowers.filter((f) => f.reason === 'sold_out');
  if (gone.length > 0) {
    badges.push({
      kind: 'discontinued',
      // Every stem of a discontinued flower is lost.
      count: gone.reduce((sum, f) => sum + f.needed, 0),
      names: gone.map((f) => f.name),
    });
  }
  if (short.length > 0) {
    badges.push({
      kind: 'sold_out',
      // Only the stems stock cannot cover today.
      count: short.reduce((sum, f) => sum + f.needed - f.available, 0),
      names: short.map((f) => f.name),
    });
  }
  const { paper, ribbon } = availability;
  if (paper || ribbon) {
    badges.push({
      kind: 'wrap',
      which: paper && ribbon ? 'both' : paper ? 'paper' : 'ribbon',
      names: [paper, ribbon].filter((o) => o !== null).map((o) => o.name),
    });
  }
  return badges.length > 0 ? badges : [{ kind: 'ok' }];
}
