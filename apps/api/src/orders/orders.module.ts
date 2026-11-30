import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DeliveryZonesModule } from '../delivery-zones/delivery-zones.module';
import { FlowersModule } from '../flowers/flowers.module';
import { OptionsModule } from '../options/options.module';
import { PaymentsModule } from '../payments/payments.module';
import { SnapshotsModule } from '../snapshots/snapshots.module';
import { StockModule } from '../stock/stock.module';
import { UsersModule } from '../users/users.module';
import { CheckoutService } from './checkout.service';
import { InternalController } from './internal.controller';
import { OrderExpiryService } from './order-expiry.service';
import { OrderNumberService } from './order-number.service';
import { OrderPaymentsService } from './order-payments.service';
import {
  Counter,
  CounterSchema,
  Order,
  OrderSchema,
  ProcessedEvent,
  ProcessedEventSchema,
} from './order.schema';
import {
  CheckoutController,
  MeOrdersController,
  MockPaymentsController,
  MockScanController,
  StripeWebhookController,
} from './orders.controller';
import { PaymentQrService } from './payment-qr.service';
import { ReservationsService } from './reservations.service';

/** Checkout, orders, payment events and reservation expiry (M4, M7, docs/SPEC.md §2–§5). */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: ProcessedEvent.name, schema: ProcessedEventSchema },
    ]),
    UsersModule,
    FlowersModule,
    OptionsModule,
    DeliveryZonesModule,
    StockModule,
    PaymentsModule,
    SnapshotsModule,
  ],
  controllers: [
    CheckoutController,
    MeOrdersController,
    StripeWebhookController,
    MockPaymentsController,
    MockScanController,
    InternalController,
  ],
  providers: [
    CheckoutService,
    OrderNumberService,
    OrderPaymentsService,
    OrderExpiryService,
    ReservationsService,
    PaymentQrService,
  ],
  exports: [OrderPaymentsService, OrderExpiryService, ReservationsService, MongooseModule],
})
export class OrdersModule {}
