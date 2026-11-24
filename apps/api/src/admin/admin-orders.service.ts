import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  ADMIN_PAGE_SIZE,
  type AdminOrder,
  type adminOrderListQuerySchema,
  type AdminOrderPage,
  type AdminOrderSort,
  type AdminPerson,
  ErrorCode,
  isCancellableStatus,
  nextOrderStatus,
  type OrderStatus,
  previousOrderStatus,
  type revertOrderStatusRequestSchema,
  todayInBusinessTz,
  toBusinessDate,
  type updateOrderStatusRequestSchema,
} from '@bloom-builder/shared';
import { type Connection, type QueryFilter, type Model, type PipelineStage, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound, searchRegex } from '../common/errors';
import { Flower } from '../flowers/flower.schema';
import type { SnapshotUrl } from '../orders/order.mapper';
import { type LeanOrder, Order } from '../orders/order.schema';
import { StockAllocator } from '../stock/stock-allocator';
import { type LeanStockLot, StockLot } from '../stock/stock-lot.schema';
import { User } from '../users/user.schema';
import {
  NEEDS_REFUND_FILTER,
  parseActor,
  toAdminOrder,
  toAdminOrderSummary,
  UNKNOWN_PERSON,
} from './admin-order.mapper';

type ListQuery = z.output<typeof adminOrderListQuerySchema>;
type StatusBody = z.output<typeof updateOrderStatusRequestSchema>;
type RevertBody = z.output<typeof revertOrderStatusRequestSchema>;

/** Reservations that never became orders: hidden from the list unless asked for. */
const HIDDEN_BY_DEFAULT: OrderStatus[] = ['pending_payment', 'expired'];

/**
 * The orders list sort. `delivery_nearest` is computed in the pipeline: upcoming deliveries
 * (today on) soonest first, then past ones most recent first.
 */
function sortStages(sort: AdminOrderSort, today: string): PipelineStage[] {
  switch (sort) {
    case 'delivery_asc':
      return [{ $sort: { 'delivery.date': 1, 'delivery.slot': 1, _id: 1 } }];
    case 'delivery_desc':
      return [{ $sort: { 'delivery.date': -1, 'delivery.slot': -1, _id: -1 } }];
    case 'newest':
      return [{ $sort: { createdAt: -1, _id: -1 } }];
    case 'delivery_nearest':
      return [
        {
          $addFields: {
            _past: { $lt: ['$delivery.date', today] },
          },
        },
        {
          $addFields: {
            _up: { $cond: ['$_past', '', '$delivery.date'] },
            _down: { $cond: ['$_past', '$delivery.date', ''] },
          },
        },
        { $sort: { _past: 1, _up: 1, _down: -1, 'delivery.slot': 1, _id: 1 } },
        { $project: { _past: 0, _up: 0, _down: 0 } },
      ];
  }
}

/**
 * Back office orders (docs/SPEC.md §8 /admin/orders): the list, one order with everything the shop
 * needs, and the admin status flow paid → preparing → out_for_delivery → delivered (one step at a
 * time) or cancelled from paid/preparing. Every change is a conditional update on the status the
 * admin saw, in a transaction; cancelling returns the stems to the lots they came from
 * (lotAllocations) and flags the payment for a manual refund.
 */
@Injectable()
export class AdminOrdersService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Flower.name) private readonly flowers: Model<Flower>,
    @InjectModel(StockLot.name) private readonly lots: Model<StockLot>,
    private readonly allocator: StockAllocator,
  ) {}

  async list(
    query: ListQuery,
    snapshotUrl: SnapshotUrl,
    now = new Date(),
  ): Promise<AdminOrderPage> {
    const and: QueryFilter<Order>[] = [];
    if (query.status) and.push({ status: query.status });
    else if (!query.needsRefund) and.push({ status: { $nin: HIDDEN_BY_DEFAULT } });
    if (query.needsRefund) and.push(NEEDS_REFUND_FILTER);
    if (query.deliveryDate) and.push({ 'delivery.date': query.deliveryDate });
    if (query.province) and.push({ 'delivery.address.province': query.province });
    if (query.customerId) and.push({ userId: new Types.ObjectId(query.customerId) });
    if (query.q) {
      const re = searchRegex(query.q);
      const matching = await this.users.find({ email: re }, { _id: 1 }).lean();
      and.push({ $or: [{ orderNo: re }, { userId: { $in: matching.map((u) => u._id) } }] });
    }
    const match: QueryFilter<Order> = and.length ? { $and: and } : {};
    const page = query.page;
    const [result] = await this.orders.aggregate<{ items: LeanOrder[]; total: { n: number }[] }>([
      { $match: match },
      ...sortStages(query.sort, todayInBusinessTz(now)),
      {
        $facet: {
          items: [{ $skip: (page - 1) * ADMIN_PAGE_SIZE }, { $limit: ADMIN_PAGE_SIZE }],
          total: [{ $count: 'n' }],
        },
      },
    ]);
    const items = result?.items ?? [];
    const people = await this.people(items.map((o) => o.userId));
    return {
      items: items.map((o) =>
        toAdminOrderSummary(
          o,
          people.get(o.userId.toHexString()) ?? UNKNOWN_PERSON(o.userId),
          snapshotUrl,
        ),
      ),
      total: result?.total[0]?.n ?? 0,
      page,
      pageSize: ADMIN_PAGE_SIZE,
    };
  }

  async get(id: string, snapshotUrl: SnapshotUrl): Promise<AdminOrder> {
    const order = await this.orders.findById(id).lean<LeanOrder>();
    if (!order) throw notFound('Order');
    return this.describe(order, snapshotUrl);
  }

  /**
   * One step of the status flow, or a cancellation. Applies only while the order is still in
   * `body.from`: a second admin (or a double click) gets 409 ORDER_STATUS_CONFLICT.
   */
  async updateStatus(
    id: string,
    body: StatusBody,
    adminId: string,
    snapshotUrl: SnapshotUrl,
    now: Date = new Date(),
  ): Promise<AdminOrder> {
    const to = body.status;
    const allowed =
      to === 'cancelled' ? isCancellableStatus(body.from) : nextOrderStatus(body.from) === to;
    if (!allowed) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ORDER_TRANSITION_INVALID,
        `An order cannot go from ${body.from} to ${to}`,
      );
    }
    const _id = new Types.ObjectId(id);
    const cancelling = to === 'cancelled';
    const reason = cancelling ? (body.reason ?? null) : null;
    const updated = await this.connection.transaction(async (session) => {
      const order = await this.orders
        .findOneAndUpdate(
          { _id, status: body.from },
          {
            $set: {
              status: to,
              ...(cancelling
                ? { cancelReason: reason, 'payment.refundStatus': 'manual_required' }
                : {}),
            },
            $push: { statusHistory: { status: to, at: now, by: `admin:${adminId}`, note: reason } },
          },
          { session, returnDocument: 'after' },
        )
        .lean<LeanOrder>();
      if (order && cancelling) await this.allocator.restore(order.lotAllocations, session);
      return order;
    });
    if (!updated) throw await this.conflict(_id);
    return this.describe(updated, snapshotUrl);
  }

  /**
   * "แก้ไขสถานะ" (M5.1): one step back from `body.from`, with a reason, recorded as a `revert` entry.
   * Never back to pending_payment, never out of cancelled/expired (previousOrderStatus). Stock is
   * untouched — every status it can go between holds the same stems. Conditional on `from` like a
   * step forward, so a double submit or a second admin gets 409 ORDER_STATUS_CONFLICT.
   */
  async revertStatus(
    id: string,
    body: RevertBody,
    adminId: string,
    snapshotUrl: SnapshotUrl,
    now: Date = new Date(),
  ): Promise<AdminOrder> {
    const to = previousOrderStatus(body.from);
    if (!to) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ORDER_TRANSITION_INVALID,
        `An order in ${body.from} cannot be stepped back`,
      );
    }
    const _id = new Types.ObjectId(id);
    const updated = await this.orders
      .findOneAndUpdate(
        { _id, status: body.from },
        {
          $set: { status: to },
          $push: {
            statusHistory: {
              status: to,
              at: now,
              by: `admin:${adminId}`,
              type: 'revert',
              note: body.reason,
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<LeanOrder>();
    if (!updated) throw await this.conflict(_id);
    return this.describe(updated, snapshotUrl);
  }

  /** 404, or 409 ORDER_STATUS_CONFLICT with the status the order is in now. */
  private async conflict(_id: Types.ObjectId): Promise<ApiException> {
    const current = await this.orders.findById(_id, { status: 1 }).lean<LeanOrder>();
    if (!current) return notFound('Order');
    return new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.ORDER_STATUS_CONFLICT,
      `The order is ${current.status} now`,
      { current: current.status },
    );
  }

  /** The money was given back by hand (refunds through Stripe are M7). */
  async markRefunded(id: string, snapshotUrl: SnapshotUrl): Promise<AdminOrder> {
    const _id = new Types.ObjectId(id);
    const order = await this.orders
      .findOneAndUpdate(
        { $and: [{ _id }, NEEDS_REFUND_FILTER] },
        { $set: { 'payment.refundStatus': 'refunded' } },
        { returnDocument: 'after' },
      )
      .lean<LeanOrder>();
    if (order) return this.describe(order, snapshotUrl);
    if (!(await this.orders.exists({ _id }))) throw notFound('Order');
    throw new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.ORDER_REFUND_NOT_REQUIRED,
      'This order has no refund to settle',
    );
  }

  /** Name and email per user id (hex). */
  async people(ids: readonly Types.ObjectId[]): Promise<Map<string, AdminPerson>> {
    if (ids.length === 0) return new Map();
    const rows = await this.users
      .find({ _id: { $in: ids } }, { name: 1, email: 1 })
      .lean<{ _id: Types.ObjectId; name: string; email: string }[]>();
    return new Map(
      rows.map((u) => [
        u._id.toHexString(),
        { id: u._id.toHexString(), name: u.name, email: u.email },
      ]),
    );
  }

  private async describe(order: LeanOrder, snapshotUrl: SnapshotUrl): Promise<AdminOrder> {
    const adminIds = order.statusHistory
      .map((h) => parseActor(h.by).adminId)
      .filter((v): v is string => v !== null && Types.ObjectId.isValid(v));
    const [customer, admins, flowerRows, lotRows] = await Promise.all([
      this.users
        .findById(order.userId, { name: 1, email: 1, phone: 1 })
        .lean<{ _id: Types.ObjectId; name: string; email: string; phone: string | null }>(),
      this.users
        .find({ _id: { $in: adminIds.map((a) => new Types.ObjectId(a)) } }, { name: 1 })
        .lean<{ _id: Types.ObjectId; name: string }[]>(),
      this.flowers
        .find({ _id: { $in: order.stems.map((s) => s.flowerId) } }, { modelKey: 1 })
        .lean<{ _id: Types.ObjectId; modelKey: string }[]>(),
      this.lots
        .find({ _id: { $in: order.lotAllocations.map((a) => a.lotId) } })
        .lean<LeanStockLot[]>(),
    ]);
    return toAdminOrder(
      order,
      {
        customer: customer
          ? {
              id: customer._id.toHexString(),
              name: customer.name,
              email: customer.email,
              phone: customer.phone ?? null,
            }
          : { ...UNKNOWN_PERSON(order.userId), phone: null },
        modelKeys: new Map(flowerRows.map((f) => [f._id.toHexString(), f.modelKey])),
        lots: new Map(
          lotRows.map((l) => [
            l._id.toHexString(),
            { receivedAt: l.receivedAt, expiresAt: toBusinessDate(l.expiresAt) },
          ]),
        ),
        adminNames: new Map(admins.map((a) => [a._id.toHexString(), a.name])),
      },
      snapshotUrl,
    );
  }
}
