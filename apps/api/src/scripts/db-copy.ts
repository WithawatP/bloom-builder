// Copies every collection (documents + indexes + views) of one database to another on the same
// cluster, then checks that each collection has the same number of documents on both sides.
// Used once to move the dev database from `bloom-builder` to `bloom-builder-dev` (the name the
// docs use). The source is only read; the target must not hold any documents yet.
import type { Connection, mongo } from 'mongoose';

export interface DbCopyOptions {
  from: string;
  to: string;
}

export interface DbCopyRow {
  collection: string;
  type: 'collection' | 'view';
  source: number;
  target: number;
  indexes: number;
}

export interface DbCopySummary {
  from: string;
  to: string;
  rows: DbCopyRow[];
  /** Every collection has the same count on both sides and the same index names. */
  ok: boolean;
}

const BATCH = 1000;
const DB_NAME = /^[A-Za-z0-9_-]{1,63}$/;

export function parseDbCopyArgs(argv: readonly string[]): DbCopyOptions {
  const value = (flag: string) => {
    const arg = argv.find((a) => a.startsWith(`--${flag}=`));
    return arg ? arg.slice(flag.length + 3).trim() : '';
  };
  const from = value('from');
  const to = value('to');
  if (!from || !to) throw new Error('Usage: db:copy -- --from=<database> --to=<database>');
  for (const name of [from, to]) {
    if (!DB_NAME.test(name)) throw new Error(`"${name}" is not a valid database name`);
  }
  if (from === to) throw new Error('--from and --to must be different databases');
  return { from, to };
}

/** Never writes into a production database, and never runs with NODE_ENV=production. */
export function assertDbCopyAllowed(nodeEnv: string | undefined, to: string): void {
  if (nodeEnv === 'production' || /prod/i.test(to)) {
    throw new Error(`db:copy refuses to write into "${to}" (production)`);
  }
}

export async function copyDatabase(
  connection: Connection,
  { from, to }: DbCopyOptions,
): Promise<DbCopySummary> {
  const client = connection.getClient();
  const source = client.db(from);
  const target = client.db(to);

  const infos = (await source.listCollections({}, { nameOnly: false }).toArray()).filter(
    (c) => !c.name.startsWith('system.'),
  );
  if (infos.length === 0) throw new Error(`Database "${from}" has no collections`);

  // Refuse before writing anything if the target already holds data.
  for (const info of infos) {
    if (info.type === 'view') continue;
    const existing = await target.collection(info.name).estimatedDocumentCount();
    if (existing > 0) {
      throw new Error(
        `"${to}.${info.name}" already has ${existing} documents — db:copy only fills an empty database`,
      );
    }
  }

  const collections = infos.filter((c) => c.type !== 'view');
  const views = infos.filter((c) => c.type === 'view');

  for (const info of collections) {
    const options = (info as { options?: Record<string, unknown> }).options ?? {};
    const exists = (await target.listCollections({ name: info.name }).toArray()).length > 0;
    if (!exists) await target.createCollection(info.name, options);

    const cursor = source.collection(info.name).find({}, { batchSize: BATCH });
    let batch: Record<string, unknown>[] = [];
    for await (const doc of cursor) {
      batch.push(doc);
      if (batch.length >= BATCH) {
        await target.collection(info.name).insertMany(batch, { ordered: false });
        batch = [];
      }
    }
    if (batch.length > 0) await target.collection(info.name).insertMany(batch, { ordered: false });

    // Indexes after the data (faster, and the data already satisfies the unique ones).
    const indexes = await source.collection(info.name).listIndexes().toArray();
    for (const index of indexes) {
      if (index.name === '_id_') continue;
      const { key, v: _v, ns: _ns, ...indexOptions } = index;
      await target.collection(info.name).createIndex(key as mongo.IndexSpecification, indexOptions);
    }
  }

  for (const view of views) {
    const options = (view as { options?: Record<string, unknown> }).options ?? {};
    const exists = (await target.listCollections({ name: view.name }).toArray()).length > 0;
    if (!exists) await target.createCollection(view.name, options);
  }

  const rows: DbCopyRow[] = [];
  let ok = true;
  for (const info of collections) {
    const [s, t, si, ti] = await Promise.all([
      source.collection(info.name).countDocuments(),
      target.collection(info.name).countDocuments(),
      source.collection(info.name).listIndexes().toArray(),
      target.collection(info.name).listIndexes().toArray(),
    ]);
    const names = (list: { name?: string }[]) =>
      list
        .map((i) => i.name ?? '')
        .sort()
        .join(',');
    if (s !== t || names(si) !== names(ti)) ok = false;
    rows.push({
      collection: info.name,
      type: 'collection',
      source: s,
      target: t,
      indexes: ti.length,
    });
  }
  for (const view of views) {
    rows.push({ collection: view.name, type: 'view', source: 0, target: 0, indexes: 0 });
  }
  rows.sort((a, b) => a.collection.localeCompare(b.collection));
  return { from, to, rows, ok };
}
