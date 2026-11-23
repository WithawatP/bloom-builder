// `pnpm --filter api migrate:snapshot-keys` — M4.4: orders keep only the snapshot key; drops the old
// stored `snapshotImageUrl` (filling `snapshotKey` from it where missing) in the database in
// MONGODB_URI (apps/api/.env). Safe to re-run.
import mongoose from 'mongoose';
import { seedEnvSource } from '../seed/seed-env';
import { migrateSnapshotKeys } from './snapshot-keys';

async function main(): Promise<void> {
  const uri = seedEnvSource().MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (apps/api/.env)');
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const s = await migrateSnapshotKeys(connection);
    console.log(
      `migrate:snapshot-keys on "${connection.name}": ${s.scanned} orders had snapshotImageUrl, ` +
        `${s.keyed} got their snapshotKey from it, ${s.unset} had it removed`,
    );
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
