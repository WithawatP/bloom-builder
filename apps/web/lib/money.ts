// Money is integer satang everywhere (CLAUDE.md rule 1); this only formats it for display.

const wholeBaht = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const bahtAndSatang = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });

/** 39000 → "฿390", 3950 → "฿39.50", 120000 → "฿1,200" (no space after ฿, DESIGN.md §3). */
export function formatBaht(satang: number): string {
  const format = satang % 100 === 0 ? wholeBaht : bahtAndSatang;
  return `฿${format.format(satang / 100)}`;
}

/**
 * A price typed in baht ("39", "39.5", "1,200") → integer satang, or null when it is not a
 * non-negative amount with at most two decimals. Forms take baht; the api stores satang (rule 1).
 */
export function satangFromBaht(text: string): number | null {
  const clean = text.replaceAll(',', '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.split('.');
  const satang = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(satang) ? satang : null;
}

/** 3950 → "39.50", 4000 → "40" — the value of a baht input. */
export function bahtFromSatang(satang: number): string {
  const whole = Math.floor(satang / 100);
  const rest = satang % 100;
  return rest === 0 ? String(whole) : `${whole}.${String(rest).padStart(2, '0')}`;
}
