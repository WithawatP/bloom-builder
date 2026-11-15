// Money is integer satang everywhere (CLAUDE.md rule 1); this only formats it for display.

const wholeBaht = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const bahtAndSatang = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });

/** 39000 → "฿390", 3950 → "฿39.50", 120000 → "฿1,200" (no space after ฿, DESIGN.md §3). */
export function formatBaht(satang: number): string {
  const format = satang % 100 === 0 ? wholeBaht : bahtAndSatang;
  return `฿${format.format(satang / 100)}`;
}
