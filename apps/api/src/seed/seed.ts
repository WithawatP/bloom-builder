import type { INestApplicationContext } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import {
  addDays,
  emailSchema,
  passwordSchema,
  startOfBusinessDay,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { type Model, Types } from 'mongoose';
import { z } from 'zod';
import { DeliveryZone } from '../delivery-zones/delivery-zone.schema';
import { Flower } from '../flowers/flower.schema';
import { Option } from '../options/option.schema';
import { StockLot } from '../stock/stock-lot.schema';
import { PasswordService } from '../users/password.service';
import { User } from '../users/user.schema';
import {
  RETIRED_SEED_FLOWER_SLUGS,
  RETIRED_SEED_OPTIONS,
  SEED_CUSTOMER_ADDRESS,
  SEED_DELIVERY_ZONES,
  SEED_FLOWERS,
  SEED_OPTIONS,
  seedLotsFor,
} from './seed-data';

const seedEnvSchema = z.object({
  SEED_ADMIN_EMAIL: emailSchema,
  SEED_ADMIN_PASSWORD: passwordSchema,
  SEED_CUSTOMER_EMAIL: emailSchema,
  SEED_CUSTOMER_PASSWORD: passwordSchema,
});
export type SeedEnv = z.output<typeof seedEnvSchema>;

export function readSeedEnv(raw: Record<string, string | undefined>): SeedEnv {
  const result = seedEnvSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid seed environment (see .env.example):\n  - ${problems.join('\n  - ')}`);
  }
  return result.data;
}

export interface SeedOptions {
  now?: Date;
  /**
   * Delete the flowers, lots and options this seed owns (current and retired seed entries) before
   * seeding, so a development database picks up a changed demo catalog. Admin-created rows stay.
   */
  resetCatalog?: boolean;
}

export interface CatalogSeedSummary {
  flowers: number;
  lots: number;
  options: number;
  deliveryZones: number;
  /** Documents created by this run (0 on a re-run). */
  inserted: number;
  /** Seed-owned catalog documents removed by `resetCatalog`. */
  removed: number;
  /** Retired seed options switched off by this run (e.g. the olive ribbon, replaced by green). */
  retired: number;
}

export interface SeedSummary extends CatalogSeedSummary {
  users: number;
}

const SEED_LOT_NOTE = (slug: string, n: number) => `[seed] ${slug} #${n}`;

/**
 * Idempotent: every document is upserted by a natural key (slug, type+name, province, email,
 * flower+seed note), so running it again creates nothing new. Catalog rows and lots are only
 * written on insert, so admin edits and sold stock survive a re-run (unless `resetCatalog`). Options
 * an earlier seed created and this one retired (RETIRED_SEED_OPTIONS) are switched off on every run
 * — kept, not deleted, so presets and orders that use them still resolve (shown as discontinued) —
 * so a plain re-run is enough after the catalog changes. The two demo accounts always get the role
 * and password from the environment.
 */
export async function runSeed(
  app: INestApplicationContext,
  env: SeedEnv,
  options: SeedOptions = {},
): Promise<SeedSummary> {
  const catalog = await seedCatalog(app, options);
  const accounts = await seedDemoAccounts(app, env);
  return { ...catalog, users: accounts.users, inserted: catalog.inserted + accounts.inserted };
}

/**
 * The shop's catalog only — flowers with their seed lots, papers, ribbons and delivery zones; no
 * accounts, no orders. The development seed (runSeed) and the production seed (M7,
 * production-seed.ts) share it.
 */
export async function seedCatalog(
  app: INestApplicationContext,
  { now = new Date(), resetCatalog = false }: SeedOptions = {},
): Promise<CatalogSeedSummary> {
  const flowers = app.get<Model<Flower>>(getModelToken(Flower.name));
  const lots = app.get<Model<StockLot>>(getModelToken(StockLot.name));
  const options = app.get<Model<Option>>(getModelToken(Option.name));
  const zones = app.get<Model<DeliveryZone>>(getModelToken(DeliveryZone.name));

  let inserted = 0;
  const count = (res: { upsertedCount?: number }) => {
    inserted += res.upsertedCount ?? 0;
  };
  const today = todayInBusinessTz(now);

  let removed = 0;
  if (resetCatalog) {
    const slugs = [...SEED_FLOWERS.map((f) => f.slug), ...RETIRED_SEED_FLOWER_SLUGS];
    const owned = await flowers.find({ slug: { $in: slugs } }, { _id: 1 }).lean();
    const ownedIds = owned.map((f) => f._id);
    const optionKeys = [
      ...SEED_OPTIONS.map((o) => ({ type: o.type, 'name.en': o.name.en })),
      ...RETIRED_SEED_OPTIONS.map((o) => ({ type: o.type, 'name.en': o.nameEn })),
    ];
    const results = await Promise.all([
      lots.deleteMany({ flowerId: { $in: ownedIds } }),
      flowers.deleteMany({ _id: { $in: ownedIds } }),
      options.deleteMany({ $or: optionKeys }),
    ]);
    removed = results.reduce((n, r) => n + r.deletedCount, 0);
  }

  for (const [index, flower] of SEED_FLOWERS.entries()) {
    const { soldOut: _soldOut, ...doc } = flower;
    count(
      await flowers.updateOne(
        { slug: flower.slug },
        {
          $setOnInsert: { ...doc, thumbnailUrl: null, isActive: true, deletedAt: null },
        },
        { upsert: true },
      ),
    );
    const saved = await flowers.findOne({ slug: flower.slug }, { _id: 1 }).lean();
    if (!saved) throw new Error(`Seed flower ${flower.slug} missing after upsert`);

    for (const [n, lot] of seedLotsFor(flower, index).entries()) {
      count(
        await lots.updateOne(
          { flowerId: saved._id, note: SEED_LOT_NOTE(flower.slug, n + 1) },
          {
            $setOnInsert: {
              quantityReceived: lot.quantityReceived,
              quantityRemaining: lot.quantityRemaining,
              receivedAt: new Date(
                startOfBusinessDay(addDays(today, -lot.receivedDaysAgo)).getTime() + 9 * 3_600_000,
              ),
              expiresAt: startOfBusinessDay(addDays(today, lot.expiresInDays)),
              createdBy: null,
            },
          },
          { upsert: true },
        ),
      );
    }
  }

  const retiredKeys = RETIRED_SEED_OPTIONS.map((o) => ({ type: o.type, 'name.en': o.nameEn }));
  const retired = retiredKeys.length
    ? (
        await options.updateMany(
          { $or: retiredKeys, isActive: true },
          { $set: { isActive: false } },
        )
      ).modifiedCount
    : 0;

  for (const [index, option] of SEED_OPTIONS.entries()) {
    count(
      await options.updateOne(
        { type: option.type, 'name.en': option.name.en },
        { $setOnInsert: { ...option, isActive: true, sortOrder: index } },
        { upsert: true },
      ),
    );
  }

  for (const zone of SEED_DELIVERY_ZONES) {
    count(
      await zones.updateOne(
        { province: zone.province },
        { $setOnInsert: { ...zone, isActive: true } },
        { upsert: true },
      ),
    );
  }

  const [flowerCount, lotCount, optionCount, zoneCount] = await Promise.all([
    flowers.countDocuments({ slug: { $in: SEED_FLOWERS.map((f) => f.slug) } }),
    lots.countDocuments({ note: /^\[seed\] / }),
    options.countDocuments(),
    zones.countDocuments(),
  ]);
  return {
    flowers: flowerCount,
    lots: lotCount,
    options: optionCount,
    deliveryZones: zoneCount,
    inserted,
    removed,
    retired,
  };
}

/** The demo admin and customer from SEED_* (development and test databases only). */
async function seedDemoAccounts(
  app: INestApplicationContext,
  env: SeedEnv,
): Promise<{ users: number; inserted: number }> {
  const users = app.get<Model<User>>(getModelToken(User.name));
  const passwords = app.get(PasswordService);
  let inserted = 0;
  const count = (res: { upsertedCount?: number }) => {
    inserted += res.upsertedCount ?? 0;
  };

  const accounts = [
    {
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
      role: 'admin',
      name: 'Admin',
    },
    {
      email: env.SEED_CUSTOMER_EMAIL,
      password: env.SEED_CUSTOMER_PASSWORD,
      role: 'customer',
      name: 'ลูกค้าตัวอย่าง',
    },
  ] as const;
  for (const account of accounts) {
    const passwordHash = await passwords.hash(account.password);
    count(
      await users.updateOne(
        { email: account.email },
        {
          $set: { passwordHash, role: account.role, isDisabled: false },
          $setOnInsert: {
            name: account.name,
            phone: '0812345678',
            locale: 'th',
            authProviders: [{ provider: 'local' }],
            addresses:
              account.role === 'customer'
                ? [{ _id: new Types.ObjectId(), ...SEED_CUSTOMER_ADDRESS }]
                : [],
          },
        },
        { upsert: true },
      ),
    );
  }

  // (M5.2) Seeded accounts count as confirmed; the seeded admin has been one since it was made.
  const seededEmails = accounts.map((a) => a.email);
  await users.updateMany(
    { email: { $in: seededEmails }, emailVerifiedAt: null },
    { $set: { emailVerifiedAt: new Date() }, $unset: { unverifiedExpiresAt: 1 } },
  );
  await users.collection.updateMany(
    { email: { $in: seededEmails }, role: 'admin', adminSince: null },
    [{ $set: { adminSince: '$createdAt' } }],
  );

  const userCount = await users.countDocuments({ email: { $in: accounts.map((a) => a.email) } });
  return { users: userCount, inserted };
}
