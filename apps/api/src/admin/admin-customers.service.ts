import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  ADMIN_PAGE_SIZE,
  type AdminCustomer,
  type adminCustomerListQuerySchema,
  type AdminCustomerPage,
  type AdminCustomerSort,
  type AdminCustomerSummary,
  type DeleteCustomerResponse,
  ErrorCode,
  type OpenOrdersDetails,
  type OrderStatus,
  SALES_ORDER_STATUSES,
  type updateCustomerRequestSchema,
} from '@bloom-builder/shared';
import {
  type ClientSession,
  type Connection,
  type Model,
  type PipelineStage,
  type QueryFilter,
  Types,
} from 'mongoose';
import type { z } from 'zod';
import { EmailToken } from '../auth/email-token.schema';
import { ApiException } from '../common/api-exception';
import { notFound, searchRegex } from '../common/errors';
import type { SnapshotUrl } from '../orders/order.mapper';
import { type LeanOrder, Order } from '../orders/order.schema';
import type { LeanPreset } from '../presets/preset.schema';
import { Preset } from '../presets/preset.schema';
import { PresetsService } from '../presets/presets.service';
import { RATE_LIMIT_COLLECTION } from '../rate-limit/rate-limit.service';
import { AdminInvite } from '../team/admin-invite.schema';
import { RefreshSession } from '../users/refresh-session.schema';
import { toAddressList } from '../users/user.mapper';
import { User } from '../users/user.schema';
import { OwnerService } from '../users/owner.service';
import { SessionsService } from '../users/sessions.service';
import { NEEDS_REFUND_FILTER, toAdminOrderSummary, toAdminPerson } from './admin-order.mapper';

type ListQuery = z.output<typeof adminCustomerListQuerySchema>;
type UpdateBody = z.output<typeof updateCustomerRequestSchema>;

/** Nothing left to do for the shop or the customer. */
const FINISHED_STATUSES: OrderStatus[] = ['delivered', 'cancelled', 'expired'];

/** Rate-limit counters keyed by the email address (RateLimitService ids: `<rule>:<subject>`). */
const EMAIL_RATE_LIMITS = ['login:email', 'email:cooldown', 'email:addr'];

const SORT: Record<AdminCustomerSort, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  spent_desc: { totalSpentSatang: -1, createdAt: -1, _id: -1 },
  orders_desc: { orderCount: -1, createdAt: -1, _id: -1 },
};

interface UserRow {
  _id: Types.ObjectId;
  email: string;
  name: string;
  phone?: string | null;
  role: AdminCustomerSummary['role'];
  isDisabled: boolean;
  emailVerifiedAt?: Date | null;
  unverifiedExpiresAt?: Date;
  createdAt: Date;
  orderCount: number;
  totalSpentSatang: number;
  lastOrderAt: Date | null;
}

/** Order count, total spent and last order of each user: sales only (paid and later, not cancelled). */
const SALES_STAGES: PipelineStage[] = [
  {
    $lookup: {
      from: 'orders',
      let: { uid: '$_id' },
      pipeline: [
        {
          $match: {
            $expr: { $eq: ['$userId', '$$uid'] },
            status: { $in: [...SALES_ORDER_STATUSES] },
          },
        },
        {
          $group: {
            _id: null,
            n: { $sum: 1 },
            total: { $sum: '$pricing.totalSatang' },
            last: { $max: '$createdAt' },
          },
        },
      ],
      as: '_sales',
    },
  },
  {
    $addFields: {
      orderCount: { $ifNull: [{ $first: '$_sales.n' }, 0] },
      totalSpentSatang: { $ifNull: [{ $first: '$_sales.total' }, 0] },
      lastOrderAt: { $ifNull: [{ $first: '$_sales.last' }, null] },
    },
  },
  { $project: { _sales: 0, passwordHash: 0, addresses: 0, authProviders: 0 } },
];

function toSummary(u: UserRow, isOwner: (email: string) => boolean): AdminCustomerSummary {
  return {
    id: u._id.toHexString(),
    email: u.email,
    name: u.name,
    phone: u.phone ?? null,
    role: u.role,
    isDisabled: u.isDisabled,
    isOwner: isOwner(u.email),
    emailVerified: !!u.emailVerifiedAt,
    autoDeleteAt:
      !u.emailVerifiedAt && u.unverifiedExpiresAt ? u.unverifiedExpiresAt.toISOString() : null,
    orderCount: u.orderCount,
    totalSpentSatang: u.totalSpentSatang,
    lastOrderAt: u.lastOrderAt ? u.lastOrderAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
  };
}

/**
 * Back office customers (docs/SPEC.md §8 /admin/customers): search, one customer with addresses,
 * orders and presets, edit name/phone, disable/enable, and (owner only) delete. The owner
 * (OWNER_EMAIL) cannot be disabled. Disabling revokes every session at once; the access-token
 * strategy re-reads the user per request, so the account is signed out immediately and login
 * answers AUTH_ACCOUNT_DISABLED.
 */
@Injectable()
export class AdminCustomersService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(Preset.name) private readonly presets: Model<Preset>,
    private readonly presetService: PresetsService,
    private readonly sessions: SessionsService,
    private readonly owner: OwnerService,
  ) {}

  private readonly isOwner = (email: string): boolean => this.owner.isOwnerEmail(email);

  async list(query: ListQuery): Promise<AdminCustomerPage> {
    const match: QueryFilter<User> = {
      emailVerifiedAt: query.verification === 'verified' ? { $ne: null } : null,
    };
    if (query.role) match.role = query.role;
    if (query.disabled !== undefined) match.isDisabled = query.disabled;
    if (query.q) {
      const re = searchRegex(query.q);
      // Phones are stored as digits: "081-234-5678" finds 0812345678.
      const digits = query.q.replace(/\D/g, '');
      match.$or = [
        { name: re },
        { email: re },
        ...(digits.length >= 3 ? [{ phone: searchRegex(digits) }] : []),
      ];
    }
    const [result] = await this.users.aggregate<{ items: UserRow[]; total: { n: number }[] }>([
      { $match: match },
      ...SALES_STAGES,
      { $sort: SORT[query.sort] },
      {
        $facet: {
          items: [{ $skip: (query.page - 1) * ADMIN_PAGE_SIZE }, { $limit: ADMIN_PAGE_SIZE }],
          total: [{ $count: 'n' }],
        },
      },
    ]);
    return {
      items: (result?.items ?? []).map((u) => toSummary(u, this.isOwner)),
      total: result?.total[0]?.n ?? 0,
      page: query.page,
      pageSize: ADMIN_PAGE_SIZE,
    };
  }

  async get(id: string, snapshotUrl: SnapshotUrl, viewerId: string): Promise<AdminCustomer> {
    const _id = new Types.ObjectId(id);
    const [row] = await this.users.aggregate<UserRow>([{ $match: { _id } }, ...SALES_STAGES]);
    const user = await this.users.findById(_id).lean();
    if (!row || !user) throw notFound('Customer');
    const [orders, presets] = await Promise.all([
      this.orders
        .find({ userId: _id, status: { $ne: 'pending_payment' } })
        .sort({ createdAt: -1, _id: -1 })
        .lean<LeanOrder[]>(),
      this.presets.find({ userId: _id }).sort({ updatedAt: -1, _id: -1 }).lean<LeanPreset[]>(),
    ]);
    const person = toAdminPerson({ _id, name: user.name, email: user.email });
    const viewer = await this.users.findById(viewerId, { email: 1 }).lean<Pick<User, 'email'>>();
    return {
      ...toSummary(row, this.isOwner),
      locale: user.locale,
      addresses: toAddressList(user.addresses ?? []),
      orders: orders.map((o) => toAdminOrderSummary(o, person, snapshotUrl)),
      presets: await this.presetService.toDtos(presets),
      viewerIsOwner: !!viewer && this.owner.isOwnerEmail(viewer.email),
    };
  }

  async update(
    id: string,
    body: UpdateBody,
    adminId: string,
    snapshotUrl: SnapshotUrl,
  ): Promise<AdminCustomer> {
    if (body.isDisabled === true && id === adminId) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ADMIN_SELF_DISABLE,
        'You cannot disable your own account',
      );
    }
    const _id = new Types.ObjectId(id);
    if (body.isDisabled === true) {
      const target = await this.users.findById(_id, { email: 1 }).lean<Pick<User, 'email'>>();
      if (!target) throw notFound('Customer');
      this.owner.assertNotOwner(target);
    }
    const $set: Partial<User> = {};
    if (body.name !== undefined) $set.name = body.name;
    if (body.phone !== undefined) $set.phone = body.phone;
    if (body.isDisabled !== undefined) $set.isDisabled = body.isDisabled;
    const res = await this.users.updateOne({ _id }, { $set });
    if (res.matchedCount === 0) throw notFound('Customer');
    if (body.isDisabled === true) await this.sessions.revokeAllForUser(_id);
    return this.get(id, snapshotUrl, adminId);
  }

  /**
   * Owner only (403 OWNER_ONLY). Deletes the account and everything personal in one transaction:
   * the user (profile, addresses), presets, sessions, email links, invitations to the address and
   * the rate-limit counters keyed by it. Orders stay — they keep the delivery address they were
   * placed with and show as a deleted customer. Refused for the owner (OWNER_PROTECTED), another
   * admin (ACCOUNT_IS_ADMIN) and while an order is in progress or owed a refund
   * (409 ACCOUNT_HAS_OPEN_ORDERS).
   */
  async delete(id: string, actorId: string): Promise<DeleteCustomerResponse> {
    const actor = await this.users.findById(actorId, { email: 1 }).lean<Pick<User, 'email'>>();
    if (!actor || !this.owner.isOwnerEmail(actor.email)) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        ErrorCode.OWNER_ONLY,
        'Only the owner can delete accounts',
      );
    }
    const _id = new Types.ObjectId(id);
    let ordersKept = 0;
    await this.connection.transaction(async (session: ClientSession) => {
      const target = await this.users
        .findById(_id, { email: 1, role: 1 })
        .session(session)
        .lean<Pick<User, 'email' | 'role'>>();
      if (!target) throw notFound('Customer');
      this.owner.assertNotOwner(target);
      if (target.role === 'admin') {
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          ErrorCode.ACCOUNT_IS_ADMIN,
          'Remove the admin role before deleting this account',
        );
      }
      const open = await this.orders
        .find(
          { userId: _id, $or: [{ status: { $nin: FINISHED_STATUSES } }, NEEDS_REFUND_FILTER] },
          { orderNo: 1, status: 1 },
        )
        .sort({ createdAt: -1 })
        .session(session)
        .lean<Pick<LeanOrder, 'orderNo' | 'status'>[]>();
      if (open.length > 0) {
        const details: OpenOrdersDetails = {
          orders: open.map((o) => ({ orderNo: o.orderNo, status: o.status })),
        };
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ACCOUNT_HAS_OPEN_ORDERS,
          'This account has orders in progress',
          details,
        );
      }
      ordersKept = await this.orders.countDocuments({ userId: _id }).session(session);

      // One after another: operations of one transaction must not run in parallel.
      await this.users.deleteOne({ _id }, { session });
      await this.presets.deleteMany({ userId: _id }, { session });
      await this.connection
        .model<RefreshSession>(RefreshSession.name)
        .deleteMany({ userId: _id }, { session });
      await this.connection
        .model<EmailToken>(EmailToken.name)
        .deleteMany({ userId: _id }, { session });
      await this.connection
        .model<AdminInvite>(AdminInvite.name)
        .deleteMany({ email: target.email }, { session });
      await this.connection
        .collection<{ _id: string }>(RATE_LIMIT_COLLECTION)
        .deleteMany(
          { _id: { $in: EMAIL_RATE_LIMITS.map((rule) => `${rule}:${target.email}`) } },
          { session },
        );
    });
    return { ordersKept };
  }
}
