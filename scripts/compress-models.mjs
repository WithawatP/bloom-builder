// `pnpm models:compress`: Meshopt-compress every .glb in apps/web/public/models in place
// (docs/SPEC.md §7). Only `gltf-transform meshopt` (reorder, quantize, EXT_meshopt_compression):
// no dedup, join, palette or other step that could merge or rename materials. Files that are
// already compressed are skipped, so it is safe to run again after a partial export.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../apps/web/public/models/', import.meta.url));

/** The JSON chunk of a .glb (the first chunk, right after the 12-byte header). */
function glbJson(path) {
  const buf = readFileSync(path);
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + length).toString('utf8'));
}

let failed = false;
for (const name of readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  const path = join(dir, name);
  if ((glbJson(path).extensionsUsed ?? []).includes('EXT_meshopt_compression')) {
    console.log(`skip ${name} (already compressed)`);
    continue;
  }
  const before = statSync(path).size;
  const run = spawnSync('pnpm', ['exec', 'gltf-transform', 'meshopt', path, path], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (run.status !== 0) {
    failed = true;
    console.error(`FAIL ${name}`);
    continue;
  }
  const after = statSync(path).size;
  console.log(`${name}: ${(before / 1024).toFixed(1)} KB → ${(after / 1024).toFixed(1)} KB`);
}
process.exit(failed ? 1 : 0);
