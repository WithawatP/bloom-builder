import type { CatalogResponse, Preset } from '@bloom-builder/shared';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { seedAdmin } from './e2e-env';

// Presets in every state for issue #9 (preset card overflow): flowers made for the test through
// the admin api, saved into a customer's presets, then soft-deleted (discontinued) or left active
// with no stock (temporarily sold out). `cleanup()` soft-deletes whatever is left, so the shop's
// catalog looks as before.

export type PresetScenario = 'ready' | 'some_discontinued' | 'all_discontinued' | 'mixed';

/** Name a scenario's preset is saved under. */
export const SCENARIO_NAMES: Record<PresetScenario, string> = {
  ready: 'ช่อวันเกิดคุณแม่',
  some_discontinued: 'ช่อขอบคุณคุณครูที่โรงเรียน',
  all_discontinued: 'ช่อครบรอบแต่งงานปีที่สิบ',
  mixed: 'ช่อแสดงความยินดีรับปริญญา',
};

export async function presetScenarios(
  request: APIRequestContext,
  api: string,
  customerToken: string,
  scenarios: readonly PresetScenario[],
): Promise<{ presets: Record<string, Preset>; cleanup: () => Promise<void> }> {
  const login = await request.post(`${api}/auth/login`, { data: seedAdmin() });
  expect(login.status()).toBe(200);
  const admin = {
    Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}`,
  };
  const customer = { Authorization: `Bearer ${customerToken}` };
  const catalog = (await (await request.get(`${api}/catalog`)).json()) as CatalogResponse;
  const inStock = catalog.flowers.filter((f) => f.sellableStock >= 6);
  expect(inStock.length, 'flowers in stock (pnpm --filter api restock)').toBeGreaterThan(0);

  const made: string[] = [];
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  async function makeFlower(label: string): Promise<string> {
    const res = await request.post(`${api}/admin/flowers`, {
      headers: admin,
      data: {
        slug: `e2e-preset-${run}-${made.length}`,
        name: { th: `ดอกทดสอบ ${label} ${made.length}`, en: `Test ${label} ${made.length}` },
        pricePerStemSatang: 6000,
        colorHex: '#d98fa0',
        modelKey: 'rose',
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    const id = ((await res.json()) as { id: string }).id;
    made.push(id);
    return id;
  }
  const discontinue = (id: string) =>
    request.delete(`${api}/admin/flowers/${id}`, { headers: admin });

  // Flower ids per slot (0–5) for each scenario; `gone` are discontinued after saving.
  const plan: Record<PresetScenario, { stems: string[]; gone: string[] }> = {
    ready: { stems: [], gone: [] },
    some_discontinued: { stems: [], gone: [] },
    all_discontinued: { stems: [], gone: [] },
    mixed: { stems: [], gone: [] },
  };
  for (const s of scenarios) {
    if (s === 'ready') plan.ready.stems = [0, 1, 2, 3].map((i) => inStock[i % inStock.length]!.id);
    if (s === 'some_discontinued') {
      const gone = await makeFlower('gone');
      plan[s] = {
        stems: [inStock[0]!.id, gone, gone, inStock[0]!.id],
        gone: [gone],
      };
    }
    if (s === 'all_discontinued') {
      const gone = [];
      for (let i = 0; i < 6; i++) gone.push(await makeFlower('gone'));
      plan[s] = { stems: gone, gone };
    }
    if (s === 'mixed') {
      const gone = [await makeFlower('gone'), await makeFlower('gone')];
      const short = await makeFlower('short'); // active, no lots: sold out today
      plan[s] = {
        stems: [gone[0]!, gone[0]!, gone[1]!, gone[1]!, short, short],
        gone,
      };
    }
  }

  const presets: Record<string, Preset> = {};
  for (const s of scenarios) {
    const res = await request.post(`${api}/me/presets`, {
      headers: customer,
      data: {
        name: SCENARIO_NAMES[s],
        stems: plan[s].stems.map((flowerId, slot) => ({ flowerId, slot })),
        paperId: catalog.papers[0]!.id,
        ribbonId: catalog.ribbons[0]!.id,
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    presets[s] = (await res.json()) as Preset;
  }
  for (const s of scenarios) for (const id of plan[s].gone) await discontinue(id);

  return {
    presets,
    cleanup: async () => {
      for (const id of made) await discontinue(id);
    },
  };
}

/** How many px the page scrolls sideways (0 = it fits the viewport). */
export async function scrollsSideways(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}
