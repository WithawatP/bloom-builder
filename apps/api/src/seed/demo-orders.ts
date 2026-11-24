// Demo orders for the back office (M5): `pnpm --filter api seed -- --demo-orders`. Test databases
// (Playwright seeds bloom-builder-test with it); a dev database needs `--confirm-dev-database`
// (M5.1) and `pnpm --filter api cleanup:demo` removes them again. Fills the last 30 days with orders in every status so the dashboard, the orders
// list and the customers list are not empty. Never runs by itself (plain `seed` does not create
// orders) and runs once per database: if demo orders exist it adds nothing.
import type { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import {
  addDays,
  calculateBouquetPrice,
  DELIVERY_SLOTS,
  type DeliveryProvince,
  formatOrderNo,
  type IsoDate,
  MAX_STEMS_PER_BOUQUET,
  type OrderStatus,
  startOfBusinessDay,
  todayInBusinessTz,
} from '@bloom-builder/shared';
import { type Connection, type Model, Types } from 'mongoose';
import { DeliveryZone } from '../delivery-zones/delivery-zone.schema';
import { Flower, type LeanFlower } from '../flowers/flower.schema';
import { type LeanOption, Option } from '../options/option.schema';
import { Order, type StatusActor } from '../orders/order.schema';
import { type LotAllocation, StockAllocator, StockShortageError } from '../stock/stock-allocator';
import { PasswordService } from '../users/password.service';
import { User } from '../users/user.schema';

/** Demo order numbers use the per-day sequence from 9001 up, away from real checkouts. */
const DEMO_SEQ_FROM = 9001;
export const DEMO_ORDER_NO = /^BB-\d{8}-9\d{3}$/;
const DAYS = 30;

export interface DemoOrdersSummary {
  created: number;
  customers: number;
  skipped: boolean;
  byStatus: Partial<Record<OrderStatus, number>>;
}

/** The flag that lets `--demo-orders` write to a dev database anyway (M5.1). */
export const CONFIRM_DEV_FLAG = '--confirm-dev-database';

/**
 * `bloom-builder-test` (Playwright), `bloom_builder_test` (jest)… A positive check on purpose: a
 * dev database is not always named `-dev` (this project's was plain `bloom-builder` until M5.2).
 */
export function isTestDatabase(databaseName: string): boolean {
  return /(^|[-_])test($|[-_])/i.test(databaseName);
}

/**
 * Demo orders invent sales: never on production, and (M5.1) only on a test database unless
 * `--confirm-dev-database` is given — they are for the database Playwright seeds (and the review
 * pack); in dev they mix with real tries and hold real stems.
 */
export function assertDemoOrdersAllowed(
  nodeEnv: string | undefined,
  databaseName: string,
  { confirmDev = false }: { confirmDev?: boolean } = {},
): void {
  if (nodeEnv === 'production')
    throw new Error('--demo-orders never runs with NODE_ENV=production');
  if (/prod/i.test(databaseName)) {
    throw new Error(`--demo-orders never runs on a production database ("${databaseName}")`);
  }
  if (!isTestDatabase(databaseName) && !confirmDev) {
    throw new Error(
      `--demo-orders is for test databases; "${databaseName}" is not one (no "test" in its name). ` +
        `Add ${CONFIRM_DEV_FLAG} to run it there anyway (remove it later with cleanup:demo).`,
    );
  }
}

/** Small deterministic PRNG (mulberry32): the same demo data on every database. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DemoCustomer {
  email: string;
  name: string;
  phone: string;
  joinedDaysAgo: number;
  address: {
    label: string;
    line1: string;
    subdistrict: string;
    district: string;
    province: DeliveryProvince;
    postcode: string;
  };
}

const BANGKOK = {
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok' as const,
  postcode: '10110',
};
const PATHUM = {
  subdistrict: 'ตำบลคลองหนึ่ง',
  district: 'อำเภอคลองหลวง',
  province: 'pathum_thani' as const,
  postcode: '12120',
};

const DEMO_CUSTOMERS: DemoCustomer[] = [
  {
    email: 'demo-ploy@bloom-builder.local',
    name: 'พลอย ศรีสุข',
    phone: '0861234501',
    joinedDaysAgo: 28,
    address: { label: 'บ้าน', line1: '12/4 ซอยสุขุมวิท 39', ...BANGKOK },
  },
  {
    email: 'demo-nat@bloom-builder.local',
    name: 'ณัฐ วงศ์ดี',
    phone: '0861234502',
    joinedDaysAgo: 22,
    address: { label: 'คอนโด', line1: '88/120 ถนนพหลโยธิน', ...PATHUM },
  },
  {
    email: 'demo-mint@bloom-builder.local',
    name: 'มินท์ แก้วใส',
    phone: '0861234503',
    joinedDaysAgo: 15,
    address: { label: 'ที่ทำงาน', line1: '1 อาคารเอ ชั้น 12', ...BANGKOK },
  },
  {
    email: 'demo-arm@bloom-builder.local',
    name: 'อาร์ม ทองคำ',
    phone: '0861234504',
    joinedDaysAgo: 9,
    address: { label: 'บ้านแม่', line1: '45 หมู่ 3', ...PATHUM },
  },
  {
    email: 'demo-fah@bloom-builder.local',
    name: 'ฟ้า ใจงาม',
    phone: '0861234505',
    joinedDaysAgo: 4,
    address: { label: 'บ้าน', line1: '7 ซอยทองหล่อ 10', ...BANGKOK },
  },
  {
    email: 'demo-beam@bloom-builder.local',
    name: 'บีม รุ่งเรือง',
    phone: '0861234506',
    joinedDaysAgo: 1,
    address: { label: 'บ้าน', line1: '300/9 ถนนรังสิต-นครนายก', ...PATHUM },
  },
];

const CARD_MESSAGES = ['สุขสันต์วันเกิดนะ', 'ขอบคุณสำหรับทุกอย่าง', 'ยินดีด้วยกับงานใหม่!', 'รักนะ', null, null];

/** 09:00 + `hours` on `date` in Bangkok. */
const atHour = (date: IsoDate, hours: number) =>
  new Date(startOfBusinessDay(date).getTime() + hours * 3_600_000);
const minutes = (d: Date, n: number) => new Date(d.getTime() + n * 60_000);

/**
 * Creates the demo customers (password = SEED_CUSTOMER_PASSWORD) and ~2 orders a day over the last
 * DAYS days. Delivered in the past, preparing / out for delivery today, paid ahead; a few
 * cancelled (one still owes a refund), one paid after it expired, a few expired. Orders that still
 * hold stems take them from the seed lots FIFO, in a transaction (CLAUDE.md rule 3).
 */
export async function seedDemoOrders(
  app: INestApplicationContext,
  {
    customerEmail,
    customerPassword,
    adminEmail,
    confirmDev = false,
    now = new Date(),
  }: {
    customerEmail: string;
    customerPassword: string;
    adminEmail: string;
    /** `--confirm-dev-database`: allow a dev database (see assertDemoOrdersAllowed). */
    confirmDev?: boolean;
    now?: Date;
  },
): Promise<DemoOrdersSummary> {
  const connection = app.get<Connection>(getConnectionToken());
  assertDemoOrdersAllowed(process.env.NODE_ENV, connection.name, { confirmDev });
  const orders = app.get<Model<Order>>(getModelToken(Order.name));
  const users = app.get<Model<User>>(getModelToken(User.name));
  const flowers = app.get<Model<Flower>>(getModelToken(Flower.name));
  const options = app.get<Model<Option>>(getModelToken(Option.name));
  const zones = app.get<Model<DeliveryZone>>(getModelToken(DeliveryZone.name));
  const allocator = app.get(StockAllocator);
  const passwords = app.get(PasswordService);

  if (await orders.exists({ orderNo: DEMO_ORDER_NO })) {
    return { created: 0, customers: 0, skipped: true, byStatus: {} };
  }
  const today = todayInBusinessTz(now);
  const admin = await users.findOne({ email: adminEmail }, { _id: 1 }).lean();
  const adminActor: StatusActor = admin ? `admin:${admin._id.toHexString()}` : 'system';

  // ---- customers ----
  const passwordHash = await passwords.hash(customerPassword);
  let newCustomers = 0;
  for (const c of DEMO_CUSTOMERS) {
    const joined = atHour(addDays(today, -c.joinedDaysAgo), 2 + (c.phone.charCodeAt(9) % 9));
    const res = await users.collection.updateOne(
      { email: c.email },
      {
        $setOnInsert: {
          email: c.email,
          passwordHash,
          role: 'customer',
          name: c.name,
          phone: c.phone,
          locale: 'th',
          authProviders: [{ provider: 'local' }],
          addresses: [
            {
              _id: new Types.ObjectId(),
              ...c.address,
              recipientName: c.name,
              recipientPhone: c.phone,
              note: null,
              isDefault: true,
            },
          ],
          isDisabled: false,
          emailVerifiedAt: joined,
          createdAt: joined,
          updatedAt: joined,
        },
      },
      { upsert: true },
    );
    newCustomers += res.upsertedCount;
  }
  const buyers = await users
    .find({
      role: 'customer',
      'addresses.0': { $exists: true },
      email: { $in: [...DEMO_CUSTOMERS.map((c) => c.email), customerEmail] },
    })
    .lean();
  if (buyers.length === 0) throw new Error('No demo customers with an address');

  // ---- catalog ----
  const [flowerRows, paperRows, ribbonRows, zoneRows] = await Promise.all([
    flowers.find({ isActive: true, deletedAt: null }).sort({ createdAt: 1 }).lean<LeanFlower[]>(),
    options.find({ type: 'paper', isActive: true }).sort({ sortOrder: 1 }).lean<LeanOption[]>(),
    options.find({ type: 'ribbon', isActive: true }).sort({ sortOrder: 1 }).lean<LeanOption[]>(),
    zones.find().lean<{ province: DeliveryProvince; feeSatang: number }[]>(),
  ]);
  if (!flowerRows.length || !paperRows.length || !ribbonRows.length) {
    throw new Error('Seed the catalog first (flowers, papers, ribbons)');
  }
  const fee = new Map(zoneRows.map((z) => [z.province, z.feeSatang]));

  // ---- orders ----
  const random = rng(20261123);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const seqOf = new Map<string, number>();
  const byStatus: Partial<Record<OrderStatus, number>> = {};
  let created = 0;

  const plan: {
    createdDay: IsoDate;
    status: OrderStatus;
    late?: boolean;
    refund?: 'manual_required' | 'refunded';
  }[] = [];
  for (let back = DAYS - 1; back >= 0; back--) {
    const day = addDays(today, -back);
    const perDay = back === 0 ? 3 : 1 + Math.floor(random() * 3);
    for (let i = 0; i < perDay; i++) plan.push({ createdDay: day, status: 'paid' });
  }
  // A few special cases, spread over the month.
  plan[3] = { ...plan[3]!, status: 'cancelled', refund: 'refunded' };
  plan[17] = { ...plan[17]!, status: 'expired' };
  plan[Math.floor(plan.length / 2)] = { ...plan[Math.floor(plan.length / 2)]!, status: 'expired' };
  plan[plan.length - 4] = {
    ...plan[plan.length - 4]!,
    status: 'cancelled',
    refund: 'manual_required',
  };
  plan[plan.length - 6] = { ...plan[plan.length - 6]!, status: 'expired', late: true };

  for (const entry of plan) {
    const buyer = pick(buyers);
    const addr = buyer.addresses.find((a) => a.isDefault) ?? buyer.addresses[0]!;
    const createdAt = atHour(entry.createdDay, 1 + random() * 13);
    const deliveryDate = addDays(entry.createdDay, 1 + Math.floor(random() * 3));
    const stemCount = 1 + Math.floor(random() * MAX_STEMS_PER_BOUQUET);
    const stems = Array.from({ length: stemCount }, (_, slot) => {
      const f = pick(flowerRows);
      return { flower: f, slot };
    });
    const paper = pick(paperRows);
    const ribbon = pick(ribbonRows);
    const pricing = calculateBouquetPrice({
      stemPricesSatang: stems.map((s) => s.flower.pricePerStemSatang),
      paperPriceSatang: paper.priceSatang,
      ribbonPriceSatang: ribbon.priceSatang,
      deliveryFeeSatang: fee.get(addr.province) ?? 0,
    });

    // Status from the delivery date, unless the plan says otherwise.
    let status: OrderStatus = entry.status;
    if (status === 'paid') {
      if (deliveryDate < today) status = 'delivered';
      else if (deliveryDate === today) status = random() < 0.5 ? 'out_for_delivery' : 'preparing';
      else status = random() < 0.4 ? 'preparing' : 'paid';
    }
    const paid = status !== 'expired' || entry.late === true;
    const paidAt = !paid
      ? null
      : entry.late
        ? // Paid after the 15-minute reservation had expired (docs/SPEC.md §5).
          minutes(createdAt, 20)
        : minutes(createdAt, 2 + Math.floor(random() * 5));

    const history: { status: OrderStatus; at: Date; by: StatusActor; note?: string | null }[] = [
      { status: 'pending_payment', at: createdAt, by: 'customer' },
    ];
    if (status === 'expired') {
      history.push({ status: 'expired', at: minutes(createdAt, 15), by: 'system' });
    } else {
      history.push({ status: 'paid', at: paidAt!, by: 'payment' });
      const flow: OrderStatus[] = ['preparing', 'out_for_delivery', 'delivered'];
      const upTo = status === 'cancelled' ? 0 : flow.indexOf(status) + 1;
      flow.slice(0, upTo).forEach((s, i) => {
        const at =
          s === 'preparing'
            ? atHour(addDays(deliveryDate, -1), 7 + i)
            : atHour(deliveryDate, 1 + i * 2);
        history.push({
          status: s,
          at: at < paidAt! ? minutes(paidAt!, 30 * (i + 1)) : at,
          by: adminActor,
        });
      });
      if (status === 'cancelled') {
        history.push({
          status: 'cancelled',
          at: minutes(paidAt!, 90),
          by: adminActor,
          note: 'ลูกค้าขอยกเลิก (ข้อมูลตัวอย่าง)',
        });
      }
    }

    const dayKey = entry.createdDay.replaceAll('-', '');
    const seq = (seqOf.get(dayKey) ?? DEMO_SEQ_FROM - 1) + 1;
    seqOf.set(dayKey, seq);
    const orderNo = formatOrderNo(entry.createdDay, seq);
    const holdsStock = status === 'paid' || status === 'preparing' || status === 'out_for_delivery';
    const needs = new Map<string, number>();
    for (const s of stems) {
      const id = s.flower._id.toHexString();
      needs.set(id, (needs.get(id) ?? 0) + 1);
    }

    await connection.transaction(async (session) => {
      let lotAllocations: LotAllocation[] = [];
      if (holdsStock) {
        try {
          lotAllocations = await allocator.allocate(needs, deliveryDate, session);
        } catch (err) {
          if (!(err instanceof StockShortageError)) throw err;
          // Not enough seed stock for this one: keep the order without a reservation.
        }
      }
      await orders.collection.insertOne(
        {
          orderNo,
          userId: buyer._id,
          status,
          stems: stems.map((s) => ({
            flowerId: s.flower._id,
            name: { th: s.flower.name.th, en: s.flower.name.en },
            colorHex: s.flower.colorHex,
            unitPriceSatang: s.flower.pricePerStemSatang,
            slot: s.slot,
          })),
          lotAllocations,
          paper: {
            optionId: paper._id,
            name: paper.name,
            colorHex: paper.colorHex,
            priceSatang: paper.priceSatang,
          },
          ribbon: {
            optionId: ribbon._id,
            name: ribbon.name,
            colorHex: ribbon.colorHex,
            priceSatang: ribbon.priceSatang,
          },
          pricing,
          delivery: {
            address: {
              label: addr.label,
              recipientName: addr.recipientName,
              recipientPhone: addr.recipientPhone,
              line1: addr.line1,
              subdistrict: addr.subdistrict,
              district: addr.district,
              province: addr.province,
              postcode: addr.postcode,
              note: addr.note ?? null,
            },
            date: deliveryDate,
            slot: pick(DELIVERY_SLOTS),
            cardMessage: pick(CARD_MESSAGES),
          },
          snapshotKey: null,
          sourcePresetId: null,
          payment: {
            provider: 'mock',
            paymentIntentId: `mock_${new Types.ObjectId().toHexString()}`,
            status: paid ? 'succeeded' : 'failed',
            paidAt,
            refundStatus: entry.refund ?? (entry.late ? 'manual_required' : 'none'),
          },
          reservationExpiresAt: minutes(createdAt, 15),
          statusHistory: history.map((h) => ({ ...h, note: h.note ?? null })),
          cancelReason: status === 'cancelled' ? 'ลูกค้าขอยกเลิก (ข้อมูลตัวอย่าง)' : null,
          createdAt,
          updatedAt: history.at(-1)!.at,
        },
        { session },
      );
    });
    created += 1;
    byStatus[status] = (byStatus[status] ?? 0) + 1;
  }
  return { created, customers: newCustomers, skipped: false, byStatus };
}
