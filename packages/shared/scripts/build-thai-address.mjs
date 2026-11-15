// Regenerates src/thai-address/data.json from kongvut/thai-province-data (MIT).
// Keeps only the delivery provinces (CLAUDE.md rule 9). Run by hand when the dataset changes:
//
//   curl -L -o /tmp/thai.json \
//     https://raw.githubusercontent.com/kongvut/thai-province-data/refs/heads/master/api/latest/province_with_district_and_sub_district.json
//   node packages/shared/scripts/build-thai-address.mjs /tmp/thai.json
//
// Thai names keep their administrative prefix (เขต/แขวง, อำเภอ/ตำบล) because the Thai name is
// what gets stored on the address; English names drop it.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SOURCE_VERSION = 'v3.1.0';
const PROVINCES = { กรุงเทพมหานคร: 'bangkok', ปทุมธานี: 'pathum_thani' };

const input = process.argv[2];
if (!input) {
  console.error(
    'usage: node packages/shared/scripts/build-thai-address.mjs <province_with_district_and_sub_district.json>',
  );
  process.exit(1);
}

const thName = (item) => `${item.prefix?.th ?? ''}${item.name.th}`.trim();
const enName = (item) => item.name.en.trim();
const byThai = (a, b) => a.name.th.localeCompare(b.name.th, 'th');
const alive = (item) => item.deleted_at == null;

const raw = JSON.parse(readFileSync(input, 'utf8'));
const provinces = raw
  .filter((p) => alive(p) && p.name.th in PROVINCES)
  .map((p) => ({
    code: PROVINCES[p.name.th],
    name: { th: p.name.th, en: enName(p) },
    districts: p.districts
      .filter(alive)
      .map((d) => ({
        name: { th: thName(d), en: enName(d) },
        subdistricts: d.sub_districts
          .filter(alive)
          .map((s) => ({
            name: { th: thName(s), en: enName(s) },
            postcode: String(s.zip_code).padStart(5, '0'),
          }))
          .sort(byThai),
      }))
      .sort(byThai),
  }));

if (provinces.length !== Object.keys(PROVINCES).length) {
  throw new Error(`expected ${Object.keys(PROVINCES).length} provinces, got ${provinces.length}`);
}

const out = {
  source: 'https://github.com/kongvut/thai-province-data',
  version: SOURCE_VERSION,
  license: 'MIT, Copyright (c) 2025 Kongvut Sangkla — see packages/shared/src/thai-address/LICENSE',
  provinces,
};

const target = fileURLToPath(new URL('../src/thai-address/data.json', import.meta.url));
writeFileSync(target, JSON.stringify(out) + '\n');
const counts = provinces.map(
  (p) =>
    `${p.code}: ${p.districts.length} districts, ${p.districts.reduce((n, d) => n + d.subdistricts.length, 0)} subdistricts`,
);
console.log(`wrote ${target}\n${counts.join('\n')}`);
