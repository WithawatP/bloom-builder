import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  type CheckoutResponse,
  type checkoutRequestSchema,
  ErrorCode,
  isDeliveryDateAllowed,
  priceBouquet,
  RESERVATION_TTL_MINUTES,
  type StockShortage,
  type ValidationIssue,
} from '@bloom-builder/shared';
import { type Connection, type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { DeliveryZone, type LeanDeliveryZone } from '../delivery-zones/delivery-zone.schema';
import { Flower, type LeanFlower } from '../flowers/flower.schema';
import { type LeanOption, Option } from '../options/option.schema';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { decodeSnapshot } from '../snapshots/image';
import {
  SNAPSHOT_STORAGE,
  type SnapshotStorage,
  SnapshotStorageError,
} from '../snapshots/snapshot-storage';
import { StockAllocator, StockShortageError } from '../stock/stock-allocator';
import { User } from '../users/user.schema';
import { OrderNumberService } from './order-number.service';
import { OrderPaymentsService, type TransitionResult } from './order-payments.service';
import { Order } from './order.schema';
import { ReservationsService } from './reservations.service';

type CheckoutInput = z.output<typeof checkoutRequestSchema>;

const badRequest = (code: ErrorCode, message: string, details?: ValidationIssue[]) =>
  new ApiException(HttpStatus.BAD_REQUEST, code, message, details);

const accountGone = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    ErrorCode.AUTH_UNAUTHORIZED,
    'This account was deleted',
  );

/**
 * POST /checkout (docs/SPEC.md §5). Re-validates the bouquet and delivery, recomputes the price
 * with the shared pricing function (the server's figure is the one charged), takes the stems FIFO
 * by lot and creates a `pending_payment` order in one transaction, then asks the payment provider
 * for a payment. If anything after the reservation fails, the order expires at once and the stems
 * go back.
 */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger('Checkout');

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Flower.name) private readonly flowers: Model<Flower>,
    @InjectModel(Option.name) private readonly options: Model<Option>,
    @InjectModel(DeliveryZone.name) private readonly zones: Model<DeliveryZone>,
    private readonly allocator: StockAllocator,
    private readonly orderNumbers: OrderNumberService,
    private readonly payments: OrderPaymentsService,
    private readonly reservations: ReservationsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
  ) {}

  async checkout(
    userId: string,
    input: CheckoutInput,
    now = new Date(),
  ): Promise<CheckoutResponse> {
    const user = await this.users
      .findById(userId, { email: 1, addresses: 1 })
      .lean<Pick<User, 'email' | 'addresses'>>();
    const address = user?.addresses.find((a) => a._id.toHexString() === input.addressId);
    if (!user || !address) {
      throw badRequest(
        ErrorCode.CHECKOUT_ADDRESS_INVALID,
        'Choose one of your delivery addresses',
        [
          {
            path: 'addressId',
            message: 'Not a deliverable address of yours',
            code: ErrorCode.CHECKOUT_ADDRESS_INVALID,
          },
        ],
      );
    }
    const zone = await this.zones
      .findOne({ province: address.province, isActive: true })
      .lean<LeanDeliveryZone>();
    if (!zone) {
      // The address is fine; the shop has stopped delivering there for now (admin, M5.1).
      throw new ApiException(
        HttpStatus.CONFLICT,
        ErrorCode.DELIVERY_ZONE_CLOSED,
        `Delivery to ${address.province} is closed for now`,
        { province: address.province },
      );
    }
    if (!isDeliveryDateAllowed(input.deliveryDate, now)) {
      throw badRequest(ErrorCode.CHECKOUT_DELIVERY_DATE_INVALID, 'Delivery date out of range', [
        {
          path: 'deliveryDate',
          message: 'Outside tomorrow … +14 days',
          code: ErrorCode.CHECKOUT_DELIVERY_DATE_INVALID,
        },
      ]);
    }
    const { flowers, paper, ribbon } = await this.loadItems(input);
    const image = decodeSnapshot(input.snapshotImage);
    if (!image) {
      throw badRequest(
        ErrorCode.SNAPSHOT_INVALID,
        'The snapshot must be a WebP or PNG of at most 800×800',
        [{ path: 'snapshotImage', message: 'Invalid snapshot', code: ErrorCode.SNAPSHOT_INVALID }],
      );
    }

    // The server's price is the one charged (CLAUDE.md rule 2).
    const stemFlowers = input.stems.map((s) => flowers.get(s.flowerId)!);
    const pricing = priceBouquet({ stems: stemFlowers, paper, ribbon, deliveryZone: zone });

    const orderId = new Types.ObjectId();
    const orderNo = await this.orderNumbers.next(now);
    const snapshotKey = await this.saveSnapshot(orderId, image);
    const needs = new Map<string, number>();
    for (const s of input.stems) needs.set(s.flowerId, (needs.get(s.flowerId) ?? 0) + 1);
    const reservationExpiresAt = new Date(now.getTime() + RESERVATION_TTL_MINUTES * 60_000);

    let released: TransitionResult[] = [];
    try {
      await this.connection.transaction(async (session) => {
        // Expired reservations of these flowers give their stems back first (M7: no per-minute
        // cron on Vercel); if this checkout aborts, so does the release.
        released = await this.reservations.releaseExpiredIn(session, now, [...needs.keys()]);
        // Conflicts with an account deletion running at the same time (User.lastCheckoutAt).
        const customer = await this.users.updateOne(
          { _id: new Types.ObjectId(userId) },
          { $set: { lastCheckoutAt: now } },
          { session, timestamps: false },
        );
        if (customer.matchedCount === 0) throw accountGone();
        const lotAllocations = await this.allocator.allocate(needs, input.deliveryDate, session);
        await this.orders.create(
          [
            {
              _id: orderId,
              orderNo,
              userId: new Types.ObjectId(userId),
              status: 'pending_payment',
              stems: input.stems.map((s) => {
                const f = flowers.get(s.flowerId)!;
                return {
                  flowerId: f._id,
                  name: { th: f.name.th, en: f.name.en },
                  colorHex: f.colorHex,
                  unitPriceSatang: f.pricePerStemSatang,
                  slot: s.slot,
                };
              }),
              lotAllocations,
              paper: optionSnapshot(paper),
              ribbon: optionSnapshot(ribbon),
              pricing,
              delivery: {
                address: {
                  label: address.label,
                  recipientName: address.recipientName,
                  recipientPhone: address.recipientPhone,
                  line1: address.line1,
                  subdistrict: address.subdistrict,
                  district: address.district,
                  province: address.province,
                  postcode: address.postcode,
                  note: address.note ?? null,
                },
                date: input.deliveryDate,
                slot: input.deliverySlot,
                cardMessage: input.cardMessage ? input.cardMessage : null,
              },
              snapshotKey,
              sourcePresetId: input.sourcePresetId
                ? new Types.ObjectId(input.sourcePresetId)
                : null,
              payment: { provider: this.provider.name, paymentIntentId: null, status: 'pending' },
              reservationExpiresAt,
              statusHistory: [{ status: 'pending_payment', at: now, by: 'customer' }],
            },
          ],
          { session },
        );
      });
    } catch (err) {
      await this.snapshots.remove(snapshotKey).catch(() => undefined);
      if (err instanceof StockShortageError) throw this.outOfStock(err, flowers);
      throw err;
    }
    // Housekeeping for the released orders; the cron retries whatever fails here.
    await this.reservations.afterCommit(released, now).catch((err: unknown) => {
      this.logger.warn(`after release: ${err instanceof Error ? err.message : String(err)}`);
    });

    try {
      const payment = await this.provider.createPayment({
        orderId: orderId.toHexString(),
        orderNo,
        amountSatang: pricing.totalSatang,
        email: user.email,
      });
      await this.orders.updateOne(
        { _id: orderId },
        {
          $set: {
            'payment.paymentIntentId': payment.paymentIntentId,
            ...(payment.qr ? { 'payment.qr': payment.qr } : {}),
          },
        },
      );
      return {
        orderId: orderId.toHexString(),
        orderNo,
        provider: this.provider.name,
        mockPaymentId: this.provider.name === 'mock' ? payment.paymentIntentId : null,
        totalSatang: pricing.totalSatang,
        reservationExpiresAt: reservationExpiresAt.toISOString(),
      };
    } catch (err) {
      this.logger.error(
        `payment for ${orderNo} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      await this.payments.settle(orderId, 'failed', 'system');
      throw new ApiException(
        HttpStatus.BAD_GATEWAY,
        ErrorCode.PAYMENT_PROVIDER_ERROR,
        'The payment provider did not respond; nothing was reserved',
      );
    }
  }

  /**
   * Stores the snapshot before anything is reserved. A storage an operator must fix (e.g. a
   * private Vercel Blob store) answers 503 SNAPSHOT_STORAGE_UNAVAILABLE, never a bare 500, and
   * logs what to do.
   */
  private async saveSnapshot(
    orderId: Types.ObjectId,
    image: NonNullable<ReturnType<typeof decodeSnapshot>>,
  ): Promise<string> {
    try {
      return await this.snapshots.savePending(
        `${orderId.toHexString()}-${randomBytes(8).toString('hex')}`,
        image,
      );
    } catch (err) {
      if (!(err instanceof SnapshotStorageError)) throw err;
      this.logger.error(`snapshot not stored: ${err.message}. ${err.hint}`);
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.SNAPSHOT_STORAGE_UNAVAILABLE,
        'The bouquet picture could not be stored; nothing was reserved',
      );
    }
  }

  /** Flowers, paper and ribbon of the bouquet — each must exist and be on sale. */
  private async loadItems(input: CheckoutInput): Promise<{
    flowers: Map<string, LeanFlower>;
    paper: LeanOption;
    ribbon: LeanOption;
  }> {
    const flowerIds = [...new Set(input.stems.map((s) => s.flowerId))];
    const [flowerRows, paper, ribbon] = await Promise.all([
      this.flowers
        .find({
          _id: { $in: flowerIds.map((f) => new Types.ObjectId(f)) },
          isActive: true,
          deletedAt: null,
        })
        .lean<LeanFlower[]>(),
      this.options
        .findOne({ _id: new Types.ObjectId(input.paperId), type: 'paper', isActive: true })
        .lean<LeanOption>(),
      this.options
        .findOne({ _id: new Types.ObjectId(input.ribbonId), type: 'ribbon', isActive: true })
        .lean<LeanOption>(),
    ]);
    const flowers = new Map(flowerRows.map((f) => [f._id.toHexString(), f]));
    const issues: ValidationIssue[] = [];
    input.stems.forEach((s, i) => {
      if (!flowers.has(s.flowerId)) {
        issues.push({
          path: `stems.${i}.flowerId`,
          message: 'Flower not on sale',
          code: ErrorCode.CHECKOUT_UNKNOWN_ITEM,
        });
      }
    });
    if (!paper)
      issues.push({
        path: 'paperId',
        message: 'No paper on sale with this id',
        code: ErrorCode.CHECKOUT_UNKNOWN_ITEM,
      });
    if (!ribbon)
      issues.push({
        path: 'ribbonId',
        message: 'No ribbon on sale with this id',
        code: ErrorCode.CHECKOUT_UNKNOWN_ITEM,
      });
    if (issues.length > 0 || !paper || !ribbon) {
      throw badRequest(ErrorCode.CHECKOUT_UNKNOWN_ITEM, issues[0]!.message, issues);
    }
    return { flowers, paper, ribbon };
  }

  private outOfStock(err: StockShortageError, flowers: Map<string, LeanFlower>): ApiException {
    const details: StockShortage[] = err.shortages.map((s) => {
      const f = flowers.get(s.flowerId)!;
      return {
        flowerId: s.flowerId,
        name: { th: f.name.th, en: f.name.en },
        needed: s.needed,
        available: s.available,
      };
    });
    return new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.CHECKOUT_OUT_OF_STOCK,
      `Not enough stems of ${details.map((d) => d.name.en).join(', ')}`,
      details,
    );
  }
}

function optionSnapshot(o: LeanOption) {
  return {
    optionId: o._id,
    name: { th: o.name.th, en: o.name.en },
    colorHex: o.colorHex,
    priceSatang: o.priceSatang,
  };
}
