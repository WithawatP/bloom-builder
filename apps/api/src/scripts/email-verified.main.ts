// `pnpm --filter api migrate:email-verified` — M5.2: marks every account from before email
// confirmation as confirmed (database in MONGODB_URI, apps/api/.env). Safe to re-run.
import mongoose from 'mongoose';
import { seedEnvSource } from '../seed/seed-env';
import { migrateEmailVerified } from './email-verified';

async function main(): Promise<void> {
  const uri = seedEnvSource().MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (apps/api/.env)');
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const s = await migrateEmailVerified(connection);
    console.log(
      `migrate:email-verified on "${s.database}": ${s.verified} accounts marked confirmed, ` +
        `${s.admins} admins got adminSince`,
    );
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
