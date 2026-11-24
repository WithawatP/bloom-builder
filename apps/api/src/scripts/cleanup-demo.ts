import type { OrderStatus } from '@bloom-builder/shared';
import type { Connection, Types } from 'mongoose';
import { DEMO_ORDER_NO } from '../seed/demo-orders';

/** The demo customers `seed --demo-orders` creates: `demo-<name>@bloom-builder.local`. */
export const DEMO_CUSTOMER_EMAIL = /^demo-[^@\s]+@bloom-builder\.local$/;

/**
 * Statuses whose stems are still out of their lots. Cancelled and expired orders already gave
 * theirs back (admin cancel / expiry), so restoring them again would double the stock.
 */
const HOLDS_STOCK: readonly OrderStatus[] = [
  'pending_payment',
  'paid',
  'preparing',
  'out_for_delivery',
  'delivered',
];

export interface DemoCleanupSummary {
  database: string;
  orders: number;
  byStatus: Partial<Record<OrderStatus, number>>;
  /** Stems put back into the lots they were taken from. */
  stemsReturned: number;
  lots: number;
  users: number;
  presets: number;
  sessions: number;
  /** Orders that changed status while the cleanup ran (left for a re-run). */
  skipped: number;
}

interface DemoOrderRow {
  _id: Types.ObjectId;
  status: OrderStatus;
  lotAllocations?: { lotId: Types.ObjectId; qty: number }[];
}

/** Never on production: by NODE_ENV or by a database name with "prod" in it. */
export function assertCleanupAllowed(nodeEnv: string | undefined, databaseName: string): void {
  if (nodeEnv === 'production') throw new Error('cleanup:demo never runs with NODE_ENV=production');
  if (/prod/i.test(databaseName)) {
    throw new Error(`cleanup:demo never runs on a production database ("${databaseName}")`);
  }
}

/**
 * Removes what `seed --demo-orders` added (M5.1): every demo order (`BB-YYYYMMDD-9nnn`) and every
 * order of a demo customer, the demo customers with their presets and refresh sessions. Each order
 * is deleted in a transaction together with returning its stems to the lots in `lotAllocations`
 * (only while it still holds them — see HOLDS_STOCK), conditional on the status it was read with.
 * `dryRun` counts without changing anything. Safe to re-run.
 */
export async function cleanupDemoData(
  connection: Connection,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<DemoCleanupSummary> {
  const users = await connection
    .collection('users')
    .find({ email: DEMO_CUSTOMER_EMAIL }, { projection: { _id: 1 } })
    .toArray();
  const userIds = users.map((u) => u._id);
  const orders = (await connection
    .collection('orders')
    .find(
      { $or: [{ orderNo: DEMO_ORDER_NO }, { userId: { $in: userIds } }] },
      { projection: { status: 1, lotAllocations: 1 } },
    )
    .toArray()) as unknown as DemoOrderRow[];

  const summary: DemoCleanupSummary = {
    database: connection.name,
    orders: 0,
    byStatus: {},
    stemsReturned: 0,
    lots: 0,
    users: 0,
    presets: 0,
    sessions: 0,
    skipped: 0,
  };
  const lotsTouched = new Set<string>();

  for (const order of orders) {
    const returns = HOLDS_STOCK.includes(order.status) ? (order.lotAllocations ?? []) : [];
    if (!dryRun) {
      const session = await connection.startSession();
      let deleted = false;
      try {
        await session.withTransaction(async () => {
          const res = await connection
            .collection('orders')
            .deleteOne({ _id: order._id, status: order.status }, { session });
          deleted = res.deletedCount === 1;
          if (!deleted) return;
          for (const { lotId, qty } of returns) {
            await connection
              .collection('stockLots')
              .updateOne({ _id: lotId }, { $inc: { quantityRemaining: qty } }, { session });
          }
        });
      } finally {
        await session.endSession();
      }
      if (!deleted) {
        summary.skipped += 1;
        continue;
      }
    }
    summary.orders += 1;
    summary.byStatus[order.status] = (summary.byStatus[order.status] ?? 0) + 1;
    for (const { lotId, qty } of returns) {
      summary.stemsReturned += qty;
      lotsTouched.add(lotId.toHexString());
    }
  }
  summary.lots = lotsTouched.size;

  const byUser = { userId: { $in: userIds } };
  if (dryRun) {
    summary.users = userIds.length;
    summary.presets = await connection.collection('presets').countDocuments(byUser);
    summary.sessions = await connection.collection('refreshSessions').countDocuments(byUser);
    return summary;
  }
  if (userIds.length > 0) {
    summary.presets = (await connection.collection('presets').deleteMany(byUser)).deletedCount;
    summary.sessions = (
      await connection.collection('refreshSessions').deleteMany(byUser)
    ).deletedCount;
    // A demo customer with an order left (changed mid-run) stays for the next run.
    const remaining = await connection
      .collection('orders')
      .distinct('userId', { userId: { $in: userIds } });
    const keep = new Set(remaining.map((id) => String(id)));
    const removable = userIds.filter((id) => !keep.has(String(id)));
    summary.users = (
      await connection.collection('users').deleteMany({ _id: { $in: removable } })
    ).deletedCount;
  }
  return summary;
}
