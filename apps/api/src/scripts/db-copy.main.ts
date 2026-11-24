// `pnpm --filter api db:copy -- --from=bloom-builder --to=bloom-builder-dev`
// Copies every collection + index of one database into an empty one on the same cluster (the
// cluster of MONGODB_URI in apps/api/.env) and checks the document counts. The source is never
// changed or dropped. Refuses a production target.
import mongoose from 'mongoose';
import { seedEnvSource } from '../seed/seed-env';
import { assertDbCopyAllowed, copyDatabase, parseDbCopyArgs } from './db-copy';

async function main(): Promise<void> {
  const options = parseDbCopyArgs(process.argv.slice(2));
  const env = seedEnvSource();
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is not set (apps/api/.env)');
  assertDbCopyAllowed(env.NODE_ENV, options.to);
  const connection = await mongoose.createConnection(env.MONGODB_URI).asPromise();
  try {
    const summary = await copyDatabase(connection, options);
    console.log(`db:copy "${summary.from}" → "${summary.to}"`);
    console.table(
      summary.rows.map((r) => ({
        collection: r.collection,
        type: r.type,
        [summary.from]: r.source,
        [summary.to]: r.target,
        indexes: r.indexes,
        match: r.source === r.target ? 'yes' : 'NO',
      })),
    );
    if (!summary.ok) {
      throw new Error('Counts or indexes differ — check the table above before switching .env');
    }
    console.log(
      `All ${summary.rows.length} collections match. "${summary.from}" was not changed.\n` +
        `Next: set the database name in MONGODB_URI (apps/api/.env) to "${summary.to}".`,
    );
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
