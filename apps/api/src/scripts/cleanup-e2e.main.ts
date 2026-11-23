// `pnpm --filter api cleanup:e2e` — removes the old Playwright accounts from the database in
// MONGODB_URI (apps/api/.env). Only `presets-e2e-*@example.com` / `presets-screens-*@example.com`.
import mongoose from 'mongoose';
import { seedEnvSource } from '../seed/seed-env';
import { cleanupE2eAccounts } from './cleanup-e2e';

async function main(): Promise<void> {
  const uri = seedEnvSource().MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (apps/api/.env)');
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const s = await cleanupE2eAccounts(connection);
    console.log(
      `cleanup:e2e on "${connection.name}" — removed ${s.users} accounts, ${s.presets} presets, ` +
        `${s.sessions} sessions, ${s.orders} orders`,
    );
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
