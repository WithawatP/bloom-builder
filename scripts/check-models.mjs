// `pnpm models:check`: every .glb in apps/web/public/models against the model contract
// (docs/SPEC.md §6–7):
// - Meshopt-compressed;
// - at most 150 KB each (flower_* 80 KB, filler_* 60 KB);
// - triangles within budget: wrap_large 3,000, wrap_small 1,800, each flower 3,000, each
//   filler 600;
// - every primitive has COLOR_0 (the baked AO the scene multiplies in);
// - wrap_*: materials Paper, PaperInner and Ribbon (the scene recolours them by name), optionally
//   Stems (fixed colour), nothing else;
// - flower_*: named flower_<kind>.v<version>.glb (M6.5: the version busts caches after a deploy);
//   materials Petal (recoloured from flower.colorHex) and Stem, optionally Leaf and Center (fixed
//   colours), nothing else;
// - filler_*: materials Leaf and Stem (fixed colours, set from sceneColors.filler), nothing else;
// - cloud: material Cloud (recoloured from sceneColors.pedestalTop), at most 1,500 triangles and
//   80 KB.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const dir = fileURLToPath(new URL('../apps/web/public/models/', import.meta.url));
const MAX_BYTES = 150 * 1000;
const FLOWER_MAX_BYTES = 80 * 1000;
const FILLER_MAX_BYTES = 60 * 1000;
const CLOUD_MAX_BYTES = 80 * 1000;
const TRIANGLES = { wrap_large: 3000, wrap_small: 1800, flower: 3000, filler: 600, cloud: 1500 };
const MATERIALS = {
  wrap_: { required: ['Paper', 'PaperInner', 'Ribbon'], optional: ['Stems'] },
  flower_: { required: ['Petal', 'Stem'], optional: ['Leaf', 'Center'] },
  filler_: { required: ['Leaf', 'Stem'], optional: [] },
  cloud: { required: ['Cloud'], optional: [] },
};
const TRIANGLE_MODE = 4;

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

let failed = false;
const files = readdirSync(dir).filter((f) => f.endsWith('.glb'));
if (files.length === 0) console.log('no models in apps/web/public/models');

for (const name of files) {
  const path = join(dir, name);
  const file = name.replace(/\.glb$/, '');
  // flower_rose.v1 → flower_rose (the rules below go by the name without its version)
  const key = file.replace(/\.v\d+$/, '');
  const problems = [];
  if (key.startsWith('flower_') && key === file) {
    problems.push('flower models carry a version: flower_<kind>.v<n>.glb');
  }
  const bytes = statSync(path).size;
  const doc = await io.read(path);
  const root = doc.getRoot();

  if (!root.listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    problems.push('not Meshopt-compressed (run pnpm models:compress)');
  }
  const maxBytes = key.startsWith('filler_')
    ? FILLER_MAX_BYTES
    : key.startsWith('flower_')
      ? FLOWER_MAX_BYTES
      : key === 'cloud'
        ? CLOUD_MAX_BYTES
        : MAX_BYTES;
  if (bytes > maxBytes) {
    problems.push(`${(bytes / 1000).toFixed(1)} KB > ${maxBytes / 1000} KB`);
  }

  let triangles = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== TRIANGLE_MODE) {
        problems.push(`${mesh.getName()}: primitive mode ${prim.getMode()}, not triangles`);
        continue;
      }
      const count = (prim.getIndices() ?? prim.getAttribute('POSITION')).getCount();
      triangles += count / 3;
      if (!prim.getAttribute('COLOR_0')) problems.push(`${mesh.getName()}: no COLOR_0`);
    }
  }
  const budget =
    TRIANGLES[key] ??
    (key.startsWith('flower_')
      ? TRIANGLES.flower
      : key.startsWith('filler_')
        ? TRIANGLES.filler
        : undefined);
  if (budget === undefined)
    problems.push('unknown model name (wrap_large, wrap_small, flower_*, filler_*, cloud)');
  else if (triangles > budget) problems.push(`${triangles} triangles > ${budget}`);

  const materials = root.listMaterials().map((m) => m.getName());
  const rule = Object.entries(MATERIALS).find(([prefix]) => key.startsWith(prefix))?.[1];
  if (rule) {
    for (const m of rule.required) {
      if (!materials.includes(m)) problems.push(`material ${m} missing`);
    }
    for (const m of materials) {
      if (!rule.required.includes(m) && !rule.optional.includes(m)) {
        problems.push(`unexpected material ${m}`);
      }
    }
  }

  const summary = `${name}: ${(bytes / 1000).toFixed(1)} KB, ${triangles} triangles, materials ${materials.join(', ')}`;
  if (problems.length) {
    failed = true;
    console.error(`FAIL ${summary}\n  - ${problems.join('\n  - ')}`);
  } else {
    console.log(`ok   ${summary}`);
  }
}
// exitCode, not process.exit(): exiting with the decoder still winding down trips a libuv assertion
// on Windows (Node 26).
process.exitCode = failed ? 1 : 0;
