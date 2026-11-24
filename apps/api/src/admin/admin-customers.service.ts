import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  ADMIN_PAGE_SIZE,
  type AdminCustomer,
  type adminCustomerListQuerySchema,
  type AdminCustomerPage,
  type AdminCustomerSort,
  type AdminCustomerSummary,
  ErrorCode,
  SALES_ORDER_STATUSES,
  type updateCustomerRequestSchema,
} from '@bloom-builder/shared';
import { type QueryFilter, type Model, type PipelineStage, Types } from 'mongoose';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception';
import { notFound, searchRegex } from '../common/errors';
import type { SnapshotUrl } from '../orders/order.mapper';
import { type LeanOrder, Order } from '../orders/order.schema';
import type { LeanPreset } from '../presets/preset.schema';
import { Preset } from '../presets/preset.schema';
import { PresetsService } from '../presets/presets.service';
import { toAddressList } from '../users/user.mapper';
import { User } from '../users/user.schema';
import { OwnerService } from '../users/owner.service';
import { SessionsService } from '../users/sessions.service';
import { toAdminOrderSummary } from './admin-order.mapper';

type ListQuery = z.output<typeof adminCustomerListQuerySchema>;
type UpdateBody = z.output<typeof updateCustomerRequestSchema>;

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
 * orders and presets, edit name/phone, disable/enable. Accounts are never deleted (soft: isDisabled).
 * The owner (OWNER_EMAIL) cannot be disabled. Disabling revokes every session at once; the access-token strategy re-reads the user per request,
 * so the account is signed out immediately and login answers AUTH_ACCOUNT_DISABLED.
 */
@Injectable()
export class AdminCustomersService {
  constructor(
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

  async get(id: string, snapshotUrl: SnapshotUrl): Promise<AdminCustomer> {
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
    const person = { id, name: user.name, email: user.email };
    return {
      ...toSummary(row, this.isOwner),
      locale: user.locale,
      addresses: toAddressList(user.addresses ?? []),
      orders: orders.map((o) => toAdminOrderSummary(o, person, snapshotUrl)),
      presets: await this.presetService.toDtos(presets),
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
    return this.get(id, snapshotUrl);
  }
}
