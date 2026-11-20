import { describe, expect, it } from 'vitest';
import { MAX_STEMS_PER_BOUQUET } from './constants';
import { ErrorCode } from './errors';
import { createPresetRequestSchema, updatePresetRequestSchema } from './preset';
import { FILL_ORDER, SLOT_COUNT } from './slots';

const id = (n: number) => n.toString(16).padStart(24, '0');
const valid = {
  name: '  ช่อของฉัน 1  ',
  stems: [
    { flowerId: id(1), slot: 3 },
    { flowerId: id(2), slot: 0 },
  ],
  paperId: id(10),
  ribbonId: id(20),
};

describe('preset schemas', () => {
  it('accepts a bouquet and trims the name', () => {
    const parsed = createPresetRequestSchema.parse(valid);
    expect(parsed.name).toBe('ช่อของฉัน 1');
    expect(parsed.stems).toHaveLength(2);
  });

  it('names are 1–40 characters after trimming', () => {
    expect(createPresetRequestSchema.safeParse({ ...valid, name: '   ' }).success).toBe(false);
    expect(createPresetRequestSchema.safeParse({ ...valid, name: 'x'.repeat(40) }).success).toBe(
      true,
    );
    expect(createPresetRequestSchema.safeParse({ ...valid, name: 'x'.repeat(41) }).success).toBe(
      false,
    );
  });

  it(`takes 1–${MAX_STEMS_PER_BOUQUET} stems in slots 0–${SLOT_COUNT - 1}`, () => {
    expect(createPresetRequestSchema.safeParse({ ...valid, stems: [] }).success).toBe(false);
    const six = FILL_ORDER.map((slot, i) => ({ flowerId: id(i + 1), slot }));
    expect(createPresetRequestSchema.safeParse({ ...valid, stems: six }).success).toBe(true);
    const seven = [...six, { flowerId: id(9), slot: 0 }];
    expect(createPresetRequestSchema.safeParse({ ...valid, stems: seven }).success).toBe(false);
    for (const slot of [-1, 6, 1.5]) {
      const stems = [{ flowerId: id(1), slot }];
      expect(createPresetRequestSchema.safeParse({ ...valid, stems }).success).toBe(false);
    }
  });

  it('refuses two stems in one slot with PRESET_SLOT_TAKEN on that field', () => {
    const stems = [
      { flowerId: id(1), slot: 2 },
      { flowerId: id(2), slot: 2 },
    ];
    const result = createPresetRequestSchema.safeParse({ ...valid, stems });
    expect(result.success).toBe(false);
    const issue = result.error!.issues[0]!;
    expect(issue.path).toEqual(['stems', 1, 'slot']);
    expect((issue as { params?: { code?: string } }).params?.code).toBe(
      ErrorCode.PRESET_SLOT_TAKEN,
    );
  });

  it('refuses unknown fields and bad ids', () => {
    expect(createPresetRequestSchema.safeParse({ ...valid, fillers: [] }).success).toBe(false);
    expect(createPresetRequestSchema.safeParse({ ...valid, paperId: 'nope' }).success).toBe(false);
  });

  it('updates any part, but not nothing', () => {
    expect(updatePresetRequestSchema.safeParse({ name: 'ใหม่' }).success).toBe(true);
    expect(updatePresetRequestSchema.safeParse({ stems: valid.stems }).success).toBe(true);
    expect(updatePresetRequestSchema.safeParse({}).success).toBe(false);
  });
});
