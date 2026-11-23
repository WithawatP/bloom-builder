import {
  addDays,
  type IsoDate,
  isIsoDate,
  startOfBusinessDay,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import type { Connection } from 'mongoose';
import { SEED_FLOWERS } from '../seed/seed-data';

/** `--until` when left out: a week from today (the shelf life of the seed's new lot). */
export const RESTOCK_DEFAULT_DAYS = 7;
/** `--qty` when left out: stems each flower should have that are still good on `until`. */
export const RESTOCK_DEFAULT_QTY = 30;
export const RESTOCK_MAX_QTY = 1000;

export interface RestockOptions {
  /** Last Bangkok calendar day the stems must still be sellable (default today + 7). */
  until?: IsoDate;
  /** Stems per flower that must be sellable on `until` (default 30). */
  qty?: number;
  now?: Date;
}

export interface RestockRow {
  slug: string;
  /** Stems still good on `until` before this run. */
  before: number;
  /** Stems in the lot this run added (0 = it had enough already). */
  added: number;
  /** Stems still good on `until` after this run. */
  sellableUntil: number;
  /** Stems sellable for tomorrow's delivery (what the builder shows) after this run. */
  sellableTomorrow: number;
}

export interface RestockSummary {
  until: IsoDate;
  qty: number;
  rows: RestockRow[];
}

/** Parses `--until=YYYY-MM-DD` and `--qty=N`; anything else is an error. */
export function parseRestockArgs(argv: readonly string[]): Pick<RestockOptions, 'until' | 'qty'> {
  const options: Pick<RestockOptions, 'until' | 'qty'> = {};
  for (const arg of argv) {
    if (arg === '--') continue;
    const match = /^--(until|qty)=(.*)$/.exec(arg);
    if (!match) throw new Error(`Unknown argument ${arg} (use --until=YYYY-MM-DD and --qty=N)`);
    const value = match[2] ?? '';
    if (match[1] === 'until') {
      if (!isIsoDate(value)) throw new Error(`--until must be YYYY-MM-DD, got "${value}"`);
      options.until = value;
    } else {
      const qty = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(qty) || qty < 1 || qty > RESTOCK_MAX_QTY) {
        throw new Error(`--qty must be a whole number from 1 to ${RESTOCK_MAX_QTY}`);
      }
      options.qty = qty;
    }
  }
  return options;
}

/**
 * Restock invents stock, so it is for dev and test databases only: refuses NODE_ENV=production
 * and any database whose name says prod (CLAUDE.md: `bloom-builder-prod`).
 */
export function assertRestockAllowed(nodeEnv: string | undefined, databaseName: string): void {
  if (nodeEnv === 'production') throw new Error('restock never runs with NODE_ENV=production');
  if (/prod/i.test(databaseName)) {
    throw new Error(`restock never runs on a production database ("${databaseName}")`);
  }
}

/**
 * `pnpm --filter api restock` (M4.4): every flower the seed owns (by slug; not the one meant to be
 * sold out, nor deleted/inactive ones) gets enough stems that are still sellable on `until`. A
 * flower with fewer than `qty` such stems gets one new lot (received now, expiring on `until`) of
 * the difference; one that has enough is left alone, so running it again adds nothing. Existing
 * lots are never changed, so FIFO keeps selling the older ones first.
 */
export async function restockSeedFlowers(
  connection: Connection,
  { until: requested, qty = RESTOCK_DEFAULT_QTY, now = new Date() }: RestockOptions = {},
): Promise<RestockSummary> {
  const today = todayInBusinessTz(now);
  const until = requested ?? addDays(today, RESTOCK_DEFAULT_DAYS);
  if (until < today) throw new Error(`--until ${until} is before today (${today})`);
  const tomorrow = addDays(today, 1);
  const flowers = connection.collection('flowers');
  const lots = connection.collection('stockLots');

  const slugs = SEED_FLOWERS.filter((f) => !f.soldOut).map((f) => f.slug);
  const docs = await flowers
    .find(
      { slug: { $in: slugs }, isActive: true, deletedAt: null },
      { projection: { _id: 1, slug: 1 } },
    )
    .toArray();
  const bySlug = new Map(docs.map((d) => [d.slug as string, d._id]));

  async function sellable(flowerId: unknown, date: IsoDate): Promise<number> {
    const [row] = await lots
      .aggregate<{ total: number }>([
        {
          $match: {
            flowerId,
            expiresAt: { $gte: startOfBusinessDay(date) },
            quantityRemaining: { $gt: 0 },
          },
        },
        { $group: { _id: null, total: { $sum: '$quantityRemaining' } } },
      ])
      .toArray();
    return row?.total ?? 0;
  }

  const rows: RestockRow[] = [];
  for (const slug of slugs) {
    const flowerId = bySlug.get(slug);
    if (!flowerId) continue;
    const before = await sellable(flowerId, until);
    const added = Math.max(0, qty - before);
    if (added > 0) {
      await lots.insertOne({
        flowerId,
        quantityReceived: added,
        quantityRemaining: added,
        receivedAt: now,
        expiresAt: startOfBusinessDay(until),
        note: `[restock] ${slug} ${today}`,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    rows.push({
      slug,
      before,
      added,
      sellableUntil: before + added,
      sellableTomorrow: await sellable(flowerId, tomorrow),
    });
  }
  return { until, qty, rows };
}
