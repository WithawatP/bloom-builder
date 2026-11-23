// `pnpm --filter api restock [-- --until=YYYY-MM-DD --qty=N]` — dev/test databases only.
// Tops up every seed-owned flower (except the sold-out lily) so at least N stems (default 30) are
// still sellable on --until (default today + 7, Asia/Bangkok). Re-running adds nothing while the
// stock is enough. Refuses NODE_ENV=production and any database whose name contains "prod".
import mongoose from 'mongoose';
import { seedEnvSource } from '../seed/seed-env';
import { assertRestockAllowed, parseRestockArgs, restockSeedFlowers } from '../stock/restock';

async function main(): Promise<void> {
  const options = parseRestockArgs(process.argv.slice(2));
  const env = seedEnvSource();
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is not set (apps/api/.env)');
  const connection = await mongoose.createConnection(env.MONGODB_URI).asPromise();
  try {
    assertRestockAllowed(env.NODE_ENV, connection.name);
    const summary = await restockSeedFlowers(connection, options);
    console.log(
      `restock on "${connection.name}": at least ${summary.qty} stems sellable on ${summary.until}`,
    );
    console.table(
      summary.rows.map((r) => ({
        flower: r.slug,
        before: r.before,
        added: r.added,
        [`sellable on ${summary.until}`]: r.sellableUntil,
        'sellable tomorrow': r.sellableTomorrow,
      })),
    );
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
