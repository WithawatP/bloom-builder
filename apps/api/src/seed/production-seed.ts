import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { type CatalogSeedSummary, seedCatalog } from './seed';

/** `pnpm --filter api seed:prod -- --confirm-production` (M7). */
export const CONFIRM_PRODUCTION_FLAG = '--confirm-production';

/** Production databases are named `<name>-prod` (bloom-builder-prod, CLAUDE.md "Database"). */
export const PRODUCTION_DATABASE = /-prod$/;

/**
 * The production seed writes the catalog only, so it refuses unless both the database (named
 * `…-prod`) and the person running it (`--confirm-production`) say this is production — a dev or
 * test URI left in the shell, or a forgotten flag, stops it before anything is written.
 */
export function assertProductionSeedAllowed(databaseName: string, argv: readonly string[]): void {
  if (!PRODUCTION_DATABASE.test(databaseName)) {
    throw new Error(
      `seed:prod writes only to a production database (name ending in -prod); ` +
        `MONGODB_URI points at "${databaseName}". Use \`pnpm --filter api seed\` for dev/test.`,
    );
  }
  if (!argv.includes(CONFIRM_PRODUCTION_FLAG)) {
    throw new Error(
      `seed:prod is about to write to "${databaseName}": run it again with ${CONFIRM_PRODUCTION_FLAG}`,
    );
  }
  const unsupported = argv.filter((a) => a === '--demo-orders' || a === '--reset-catalog');
  if (unsupported.length > 0) {
    throw new Error(`seed:prod does not take ${unsupported.join(', ')}`);
  }
}

/** Checks, then seeds the catalog of the database the context is connected to. */
export async function runProductionSeed(
  app: INestApplicationContext,
  argv: readonly string[],
): Promise<CatalogSeedSummary & { database: string }> {
  const connection = app.get<Connection>(getConnectionToken());
  await connection.asPromise();
  assertProductionSeedAllowed(connection.name, argv);
  await Promise.all(Object.values(connection.models).map((model) => model.createIndexes()));
  return { ...(await seedCatalog(app)), database: connection.name };
}
