// `pnpm --filter api seed:prod -- --confirm-production` (M7) — the production catalog: flowers with
// their seed lots, papers, ribbons and delivery zones. No admin or demo accounts (the owner signs up
// with OWNER_EMAIL), no demo orders. Refuses unless the database name ends in -prod and the flag is
// given. Idempotent like the dev seed: a re-run adds nothing and never overwrites admin edits.
// MONGODB_URI comes from the shell (it wins over apps/api/.env): see docs/DEPLOY.md.
import { Logger } from '@nestjs/common';
import { runProductionSeed } from './production-seed';
import { createSeedContext } from './seed.module';

async function main(): Promise<void> {
  const logger = new Logger('SeedProd');
  const app = await createSeedContext();
  try {
    const summary = await runProductionSeed(app, process.argv.slice(2));
    logger.log(
      `done on ${summary.database} — inserted ${summary.inserted} new documents, switched off ` +
        `${summary.retired} retired options. Totals: ${summary.flowers} flowers, ${summary.lots} ` +
        `seed lots, ${summary.options} options, ${summary.deliveryZones} delivery zones. ` +
        `No accounts were created.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  new Logger('SeedProd').error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
