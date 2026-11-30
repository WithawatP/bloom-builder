import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  type RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ApiExcludeController, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import {
  CUSTOMER_ORDER_STATUSES,
  type CheckoutResponse,
  checkoutRequestSchema,
  checkoutResponseSchema,
  ErrorCode,
  type Order as OrderDto,
  orderListQuerySchema,
  orderListSchema,
  orderSchema,
  type OrderSort,
  type OrderSummary,
} from '@bloom-builder/shared';
import type { Request, Response } from 'express';
import { type Model, Types } from 'mongoose';
import Stripe from 'stripe';
import type { z } from 'zod';
import { Auth } from '../auth/auth.decorator';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ApiException } from '../common/api-exception';
import { notFound } from '../common/errors';
import { ParseObjectIdPipe } from '../common/parse-object-id.pipe';
import { ApiErrorResponse, ApiZodResponse, ZodBody, ZodQuery } from '../common/zod-openapi';
import type { Env } from '../config/env';
import { MOCK_PAYMENT_ID } from '../payments/mock-payment.provider';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { SNAPSHOT_STORAGE, type SnapshotStorage } from '../snapshots/snapshot-storage';
import { CheckoutService } from './checkout.service';
import { mockScanPage } from './mock-scan.page';
import {
  requestOrigin,
  snapshotUrls,
  toOrderDto,
  toOrderSummary,
  toPaymentQr,
} from './order.mapper';
import { type PaymentOutcome, OrderPaymentsService } from './order-payments.service';
import { type LeanOrder, Order } from './order.schema';
import { PaymentQrService } from './payment-qr.service';

@ApiTags('checkout')
@Auth()
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  /** Reserve the stems, create a `pending_payment` order and its payment (docs/SPEC.md §5). */
  @Post()
  @ApiZodResponse(HttpStatus.CREATED, checkoutResponseSchema)
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_ERROR,
    ErrorCode.CHECKOUT_UNKNOWN_ITEM,
    ErrorCode.CHECKOUT_ADDRESS_INVALID,
    ErrorCode.CHECKOUT_DELIVERY_DATE_INVALID,
    ErrorCode.SNAPSHOT_INVALID,
  )
  @ApiErrorResponse(
    HttpStatus.CONFLICT,
    ErrorCode.CHECKOUT_OUT_OF_STOCK,
    ErrorCode.DELIVERY_ZONE_CLOSED,
  )
  @ApiErrorResponse(HttpStatus.BAD_GATEWAY, ErrorCode.PAYMENT_PROVIDER_ERROR)
  create(
    @CurrentUser() user: AuthUser,
    @ZodBody(checkoutRequestSchema) body: z.output<typeof checkoutRequestSchema>,
  ): Promise<CheckoutResponse> {
    return this.checkout.checkout(user.id, body);
  }
}

/** Mongo sort per `?sort=`; ties (same instant or total) fall back to newest first, then the id. */
const ORDER_SORT: Record<OrderSort, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  price_desc: { 'pricing.totalSatang': -1, createdAt: -1, _id: -1 },
  price_asc: { 'pricing.totalSatang': 1, createdAt: -1, _id: -1 },
};

/** The signed-in customer's orders. Another user's order is 404. */
@ApiTags('me/orders')
@Auth()
@Controller('me/orders')
export class MeOrdersController {
  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
    private readonly qr: PaymentQrService,
  ) {}

  /**
   * Paid and later only: pending reservations and expired checkouts are not orders yet. Sorted by
   * `?sort=` (newest by default; an unknown value is 400 VALIDATION_ERROR).
   */
  @Get()
  @ApiZodResponse(HttpStatus.OK, orderListSchema)
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR)
  async list(
    @CurrentUser() user: AuthUser,
    @ZodQuery(orderListQuerySchema) query: z.output<typeof orderListQuerySchema>,
    @Req() req: Request,
  ): Promise<OrderSummary[]> {
    const rows = await this.orders
      .find({ userId: new Types.ObjectId(user.id), status: { $in: CUSTOMER_ORDER_STATUSES } })
      .sort(ORDER_SORT[query.sort])
      .lean<LeanOrder[]>();
    const url = snapshotUrls(this.snapshots, req);
    return rows.map((row) => toOrderSummary(row, url));
  }

  /**
   * Any status, for its owner — the web polls a `pending_payment` order until it is paid, showing
   * its PromptPay QR (`payment.qr`, M7.1) meanwhile.
   */
  @Get(':id')
  @ApiZodResponse(HttpStatus.OK, orderSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Req() req: Request,
  ): Promise<OrderDto> {
    const row = await this.orders
      .findOne({ _id: new Types.ObjectId(id), userId: new Types.ObjectId(user.id) })
      .lean<LeanOrder>();
    if (!row) throw notFound('Order');
    const now = new Date();
    const qr = toPaymentQr(row, await this.qr.forOrder(row, now), {
      testMode: this.qr.testMode,
      origin: requestOrigin(req),
      now,
    });
    return toOrderDto(row, snapshotUrls(this.snapshots, req), qr);
  }
}

const STRIPE_OUTCOMES: Record<string, PaymentOutcome> = {
  'payment_intent.succeeded': 'succeeded',
  'payment_intent.payment_failed': 'failed',
  'payment_intent.canceled': 'canceled',
};

/** Stripe → api (docs/SPEC.md §5). Signed with STRIPE_WEBHOOK_SECRET, verified on the raw body. */
@ApiTags('webhooks')
@Controller('webhooks')
export class StripeWebhookController {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly payments: OrderPaymentsService,
  ) {}

  @Post('stripe')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async stripe(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ): Promise<{ received: true; result: string }> {
    const secret = this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    if (!secret) throw notFound('Route');
    let event: Stripe.Event;
    try {
      if (!req.rawBody || !signature) throw new Error('missing body or signature');
      event = Stripe.webhooks.constructEvent(req.rawBody, signature, secret);
    } catch {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.WEBHOOK_SIGNATURE_INVALID,
        'Invalid Stripe signature',
      );
    }
    const outcome = STRIPE_OUTCOMES[event.type];
    if (!outcome) return { received: true, result: 'ignored' };
    const intent = event.data.object as Stripe.PaymentIntent;
    const result = await this.payments.handleEvent({
      id: event.id,
      type: event.type,
      paymentIntentId: intent.id,
      outcome,
    });
    return { received: true, result: result.kind };
  }
}

/**
 * PAYMENT_PROVIDER=mock outside production: settle a mock payment from the fake QR screen.
 * Same handler as the Stripe webhook; settling twice is a no-op. 404 otherwise.
 */
@ApiTags('payments (mock)')
@Auth()
@Controller('payments/mock')
export class MockPaymentsController {
  constructor(
    private readonly config: ConfigService<Env, true>,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly payments: OrderPaymentsService,
    @Inject(SNAPSHOT_STORAGE) private readonly snapshots: SnapshotStorage,
  ) {}

  @Post(':id/succeed')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, orderSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  succeed(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<OrderDto> {
    return this.settle(user, id, 'succeeded', req);
  }

  @Post(':id/fail')
  @HttpCode(HttpStatus.OK)
  @ApiZodResponse(HttpStatus.OK, orderSchema)
  @ApiErrorResponse(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND)
  fail(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<OrderDto> {
    return this.settle(user, id, 'failed', req);
  }

  private async settle(
    user: AuthUser,
    id: string,
    outcome: PaymentOutcome,
    req: Request,
  ): Promise<OrderDto> {
    const enabled =
      this.provider.name === 'mock' &&
      this.config.get('NODE_ENV', { infer: true }) !== 'production';
    if (!enabled || !MOCK_PAYMENT_ID.test(id)) throw notFound('Payment');
    const filter = {
      'payment.provider': 'mock' as const,
      'payment.paymentIntentId': id,
      userId: new Types.ObjectId(user.id),
    };
    if (!(await this.orders.exists(filter))) throw notFound('Payment');
    await this.payments.handleEvent({
      id: `${id}:${outcome}`,
      type: `mock.${outcome}`,
      paymentIntentId: id,
      outcome,
    });
    return toOrderDto(
      (await this.orders.findOne(filter).lean<LeanOrder>())!,
      snapshotUrls(this.snapshots, req),
    );
  }
}

/**
 * The mock provider's stand-in for Stripe's hosted test page (M7.1): the order page's test QR and
 * "simulate scan" button open GET /payments/mock/:id/scan, whose buttons POST the outcome here and
 * settle the payment through the webhook's handler; the order page sees it on its next poll. No
 * sign-in, like Stripe's page: the random payment id is the key (a phone camera opens it). Only
 * with PAYMENT_PROVIDER=mock outside production, else 404.
 */
@ApiExcludeController()
@Controller('payments/mock')
export class MockScanController {
  constructor(
    private readonly config: ConfigService<Env, true>,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly payments: OrderPaymentsService,
  ) {}

  @Get(':id/scan')
  async page(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const order = await this.find(id);
    this.send(res, mockScanPage({ order, outcome: null }));
  }

  @Post(':id/scan')
  @HttpCode(HttpStatus.OK)
  async scan(
    @Param('id') id: string,
    @Body() body: { outcome?: unknown } | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const outcome =
      body?.outcome === 'fail' ? 'failed' : body?.outcome === 'succeed' ? 'succeeded' : null;
    if (!outcome) throw notFound('Payment');
    await this.find(id);
    await this.payments.handleEvent({
      id: `${id}:${outcome}`,
      type: `mock.${outcome}`,
      paymentIntentId: id,
      outcome,
    });
    this.send(res, mockScanPage({ order: await this.find(id), outcome }));
  }

  private async find(id: string): Promise<Pick<LeanOrder, 'orderNo' | 'status' | 'pricing'>> {
    const enabled =
      this.provider.name === 'mock' &&
      this.config.get('NODE_ENV', { infer: true }) !== 'production';
    if (!enabled || !MOCK_PAYMENT_ID.test(id)) throw notFound('Payment');
    const order = await this.orders
      .findOne(
        { 'payment.provider': 'mock', 'payment.paymentIntentId': id },
        { orderNo: 1, status: 1, pricing: 1 },
      )
      .lean<Pick<LeanOrder, 'orderNo' | 'status' | 'pricing'>>();
    if (!order) throw notFound('Payment');
    return order;
  }

  private send(res: Response, html: string): void {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(html);
  }
}
