// Saved bouquets ("presets"). Source: docs/SPEC.md §2 `presets`, §6, §9 /me/presets.
//
// A preset is { name, stems: [{ flowerId, slot }], paperId, ribbonId } — the bouquet as the
// builder stores it. Filler greenery is never saved (the scene derives it from the stems). Presets
// do not reserve stock. Reads come with the preset's state against today's catalog: which flowers
// are sold out or gone, whether the paper/ribbon was discontinued, and the price of what loading it
// would give (from the shared pricing function, CLAUDE.md rule 2).
import { z } from 'zod';
import { type IssueParams, isoDateTimeSchema, localizedTextSchema, objectIdSchema } from './common';
import { MAX_PRESETS_PER_USER, MAX_STEMS_PER_BOUQUET } from './constants';
import { ErrorCode } from './errors';
import { SLOT_COUNT, type SlotIndex } from './slots';

export const PRESET_NAME_MAX = 40;
export { MAX_PRESETS_PER_USER };

export const presetNameSchema = z.string().trim().min(1).max(PRESET_NAME_MAX);

/** A slot of the large bouquet, 0–5 (slots.ts). */
export const slotIndexSchema = z.literal([0, 1, 2, 3, 4, 5] satisfies SlotIndex[]);
if (slotIndexSchema.values.size !== SLOT_COUNT) throw new Error('slotIndexSchema out of date');

export const presetStemSchema = z.strictObject({
  flowerId: objectIdSchema,
  slot: slotIndexSchema,
});
export type PresetStem = z.output<typeof presetStemSchema>;

/** 1–6 stems, each in its own slot (a taken slot is PRESET_SLOT_TAKEN). */
export const presetStemsSchema = z
  .array(presetStemSchema)
  .min(1)
  .max(MAX_STEMS_PER_BOUQUET)
  .superRefine((stems, ctx) => {
    const seen = new Set<number>();
    stems.forEach((stem, i) => {
      if (seen.has(stem.slot)) {
        const params: IssueParams = { code: ErrorCode.PRESET_SLOT_TAKEN };
        ctx.addIssue({
          code: 'custom',
          path: [i, 'slot'],
          message: `Slot ${stem.slot} is used twice`,
          params,
        });
      }
      seen.add(stem.slot);
    });
  });

/** POST /me/presets */
export const createPresetRequestSchema = z.strictObject({
  name: presetNameSchema,
  stems: presetStemsSchema,
  paperId: objectIdSchema,
  ribbonId: objectIdSchema,
});
export type CreatePresetRequest = z.input<typeof createPresetRequestSchema>;

/** PATCH /me/presets/:id — rename, or overwrite the bouquet with the current one (or both). */
export const updatePresetRequestSchema = createPresetRequestSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');
export type UpdatePresetRequest = z.input<typeof updatePresetRequestSchema>;

/**
 * Why a flower of a preset cannot be added: `discontinued` — no longer sold (inactive, soft-deleted
 * or gone); `sold_out` — still sold, but not enough sellable stock today.
 */
export const PRESET_FLOWER_ISSUE_REASONS = ['discontinued', 'sold_out'] as const;
export type PresetFlowerIssueReason = (typeof PRESET_FLOWER_ISSUE_REASONS)[number];

/** A flower of the preset that cannot be added as saved today. */
export const presetFlowerIssueSchema = z.object({
  flowerId: objectIdSchema,
  reason: z.enum(PRESET_FLOWER_ISSUE_REASONS),
  /** null when the flower no longer exists at all. */
  name: localizedTextSchema(100).nullable(),
  /** Stems of it in the preset. */
  needed: z.int().positive(),
  /** Stems that can still be added (sellable stock, 0 when sold out or no longer sold). */
  available: z.int().nonnegative(),
});
export type PresetFlowerIssue = z.infer<typeof presetFlowerIssueSchema>;

/** A paper or ribbon of the preset that is no longer sold (e.g. the retired olive ribbon). */
export const presetOptionIssueSchema = z.object({
  optionId: objectIdSchema,
  name: localizedTextSchema(100).nullable(),
});
export type PresetOptionIssue = z.infer<typeof presetOptionIssueSchema>;

export const PRESET_STATUSES = ['ok', 'sold_out', 'discontinued'] as const;

export const presetAvailabilitySchema = z.object({
  /**
   * `ok` — loads as saved; `sold_out` — some stems cannot be added (sold out, short or no longer
   * sold); `discontinued` — only the paper/ribbon is no longer sold. Sold out wins when both.
   */
  status: z.enum(PRESET_STATUSES),
  soldOutFlowers: z.array(presetFlowerIssueSchema),
  paper: presetOptionIssueSchema.nullable(),
  ribbon: presetOptionIssueSchema.nullable(),
  /**
   * Price today of what loading the preset gives: the stems that can be added, its paper and
   * ribbon (or the defaults, when discontinued), arrangement fee; no delivery. null when no stem
   * can be added.
   */
  priceSatang: z.int().nonnegative().nullable(),
});
export type PresetAvailability = z.infer<typeof presetAvailabilitySchema>;

export const presetSchema = z.object({
  id: objectIdSchema,
  name: z.string(),
  stems: z.array(z.object({ flowerId: objectIdSchema, slot: slotIndexSchema })),
  paperId: objectIdSchema,
  ribbonId: objectIdSchema,
  availability: presetAvailabilitySchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Preset = z.infer<typeof presetSchema>;

/** GET /me/presets — newest change first. */
export const presetListSchema = z.array(presetSchema).max(MAX_PRESETS_PER_USER);
