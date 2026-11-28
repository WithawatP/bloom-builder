// `pnpm --filter api cleanup:demo [-- --dry-run]` — removes the `seed --demo-orders` data from the
// database in MONGODB_URI (apps/api/.env): demo orders (their held stems go back to their lots),
// demo customers `demo-*@bloom-builder.local`, their presets and sessions. Never on production.
import mongoose from 'mongoose';
import { seedEnvSource } from '../seed/seed-env';
import { assertCleanupAllowed, cleanupDemoData } from './cleanup-demo';

async function main(): Promise<void> {
  const uri = seedEnvSource().MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (apps/api/.env)');
  const dryRun = process.argv.includes('--dry-run');
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    assertCleanupAllowed(process.env.NODE_ENV, connection.name);
    const s = await cleanupDemoData(connection, { dryRun });
    const statuses = Object.entries(s.byStatus)
      .map(([status, n]) => `${status} ${n}`)
      .join(', ');
    console.log(
      `cleanup:demo on "${s.database}"${dryRun ? ' (dry run — nothing changed)' : ''} — ` +
        `${s.orders} orders (${statuses || 'none'}), ${s.stemsReturned} stems back into ${s.lots} lots, ` +
        `${s.users} demo customers, ${s.presets} presets, ${s.sessions} sessions` +
        (s.stemsWithoutLot
          ? ` · ${s.stemsWithoutLot} stems from ${s.lotsMissing} lots that no longer exist (catalog reset): nothing to return`
          : '') +
        (s.skipped ? ` · ${s.skipped} orders changed meanwhile, re-run to finish` : ''),
    );
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
