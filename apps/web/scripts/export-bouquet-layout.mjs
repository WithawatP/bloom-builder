// Writes assets/blender/bouquet-layout.json from lib/builder/bouquet-layout.ts — the one source
// of the bouquet sizes the Blender models are built against (docs/SPEC.md §7).
// Run with `pnpm layout:export` (Node strips the TypeScript types itself).
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { layoutReference } from '../lib/builder/bouquet-layout.ts';

const out = fileURLToPath(new URL('../../../assets/blender/bouquet-layout.json', import.meta.url));
const options = (await prettier.resolveConfig(out)) ?? {};
const json = await prettier.format(JSON.stringify(layoutReference(), null, 2), {
  ...options,
  filepath: out,
});
await writeFile(out, json);
console.log(`wrote ${out}`);
