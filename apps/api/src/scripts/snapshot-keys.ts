import type { Connection } from 'mongoose';

/** A locally stored snapshot's old full URL: `<any origin>/snapshots/<pending|orders>/<file>`. */
const LOCAL_URL =
  /^https?:\/\/[^/]+\/snapshots\/((?:pending|orders)\/[a-f\d]{24}-[a-f\d]{16}\.(?:webp|png))$/;
const BLOB_URL = /^https:\/\/[a-z\d-]+\.public\.blob\.vercel-storage\.com\/snapshots\//i;

export interface SnapshotKeysSummary {
  /** Orders that still had `snapshotImageUrl`. */
  scanned: number;
  /** Orders whose missing `snapshotKey` was filled in from the old URL. */
  keyed: number;
  /** Orders whose `snapshotImageUrl` was removed. */
  unset: number;
}

/**
 * M4.4 migration: orders used to store the snapshot's full URL (`snapshotImageUrl`, e.g.
 * `http://localhost:4000/snapshots/orders/…`, which a phone cannot load). Now only `snapshotKey`
 * is stored and the URL is built per response. For each order that still has the old field: fill
 * `snapshotKey` from it when the key is missing (local URL → `<folder>/<file>`, Blob URL → itself),
 * then drop the field. Safe to re-run (a second run finds nothing).
 */
export async function migrateSnapshotKeys(connection: Connection): Promise<SnapshotKeysSummary> {
  const orders = connection.collection('orders');
  const rows = await orders
    .find(
      { snapshotImageUrl: { $exists: true } },
      { projection: { _id: 1, snapshotImageUrl: 1, snapshotKey: 1 } },
    )
    .toArray();
  let keyed = 0;
  let unset = 0;
  for (const row of rows) {
    const url = typeof row.snapshotImageUrl === 'string' ? row.snapshotImageUrl : null;
    let key: string | null = null;
    if (!row.snapshotKey && url) {
      key = LOCAL_URL.exec(url)?.[1] ?? (BLOB_URL.test(url) ? url : null);
    }
    const res = await orders.updateOne(
      { _id: row._id },
      key
        ? { $set: { snapshotKey: key }, $unset: { snapshotImageUrl: '' } }
        : { $unset: { snapshotImageUrl: '' } },
    );
    if (key) keyed += 1;
    unset += res.modifiedCount;
  }
  return { scanned: rows.length, keyed, unset };
}
