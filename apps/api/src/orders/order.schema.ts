import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  DELIVERY_PROVINCES,
  DELIVERY_SLOTS,
  type DeliveryProvince,
  type DeliverySlot,
  ORDER_STATUSES,
  type OrderStatus,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  type PaymentProviderName,
  type PaymentStatus,
  REFUND_STATUSES,
  type RefundStatus,
  type SlotIndex,
  STATUS_ENTRY_TYPES,
  type StatusEntryType,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import { LocalizedTextProp, LocalizedTextPropSchema } from '../common/localized-text.schema';

// docs/SPEC.md §2 `orders`. Everything a customer bought is copied in (a snapshot): later catalog
// edits never change an order.

@Schema({ _id: false })
export class OrderStemEntry {
  @Prop({ type: Types.ObjectId, required: true })
  flowerId: Types.ObjectId;

  @Prop({ type: LocalizedTextPropSchema, required: true })
  name: LocalizedTextProp;

  @Prop({ type: String, required: true })
  colorHex: string;

  @Prop({ type: Number, required: true, min: 0 })
  unitPriceSatang: number;

  @Prop({ type: Number, required: true, min: 0, max: 5 })
  slot: SlotIndex;
}
const OrderStemEntrySchema = SchemaFactory.createForClass(OrderStemEntry);

@Schema({ _id: false })
export class LotAllocationEntry {
  @Prop({ type: Types.ObjectId, required: true })
  lotId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  flowerId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  qty: number;
}
const LotAllocationEntrySchema = SchemaFactory.createForClass(LotAllocationEntry);

@Schema({ _id: false })
export class OrderOptionEntry {
  @Prop({ type: Types.ObjectId, required: true })
  optionId: Types.ObjectId;

  @Prop({ type: LocalizedTextPropSchema, required: true })
  name: LocalizedTextProp;

  @Prop({ type: String, required: true })
  colorHex: string;

  @Prop({ type: Number, required: true, min: 0 })
  priceSatang: number;
}
const OrderOptionEntrySchema = SchemaFactory.createForClass(OrderOptionEntry);

@Schema({ _id: false })
export class OrderPricing {
  @Prop({ type: Number, required: true }) stemsSatang: number;
  @Prop({ type: Number, required: true }) paperSatang: number;
  @Prop({ type: Number, required: true }) ribbonSatang: number;
  @Prop({ type: Number, required: true }) arrangementSatang: number;
  @Prop({ type: Number, required: true }) deliverySatang: number;
  @Prop({ type: Number, required: true }) totalSatang: number;
}
const OrderPricingSchema = SchemaFactory.createForClass(OrderPricing);

@Schema({ _id: false })
export class OrderAddress {
  @Prop({ type: String, required: true }) label: string;
  @Prop({ type: String, required: true }) recipientName: string;
  @Prop({ type: String, required: true }) recipientPhone: string;
  @Prop({ type: String, required: true }) line1: string;
  @Prop({ type: String, required: true }) subdistrict: string;
  @Prop({ type: String, required: true }) district: string;
  @Prop({ type: String, required: true, enum: DELIVERY_PROVINCES }) province: DeliveryProvince;
  @Prop({ type: String, required: true }) postcode: string;
  @Prop({ type: String, default: null }) note: string | null;
}
const OrderAddressSchema = SchemaFactory.createForClass(OrderAddress);

@Schema({ _id: false })
export class OrderDelivery {
  @Prop({ type: OrderAddressSchema, required: true })
  address: OrderAddress;

  /** `YYYY-MM-DD`, Asia/Bangkok. */
  @Prop({ type: String, required: true })
  date: string;

  @Prop({ type: String, required: true, enum: DELIVERY_SLOTS })
  slot: DeliverySlot;

  @Prop({ type: String, default: null })
  cardMessage: string | null;
}
const OrderDeliverySchema = SchemaFactory.createForClass(OrderDelivery);

/** (M7.1) The provider's PromptPay QR links while the order waits for payment (see ProviderQr). */
@Schema({ _id: false })
export class OrderPaymentQr {
  @Prop({ type: String, default: null })
  imageUrlPng: string | null;

  @Prop({ type: String, default: null })
  imageUrlSvg: string | null;

  @Prop({ type: String, required: true })
  hostedInstructionsUrl: string;

  @Prop({ type: Date, default: null })
  expiresAt: Date | null;
}
const OrderPaymentQrSchema = SchemaFactory.createForClass(OrderPaymentQr);

@Schema({ _id: false })
export class OrderPayment {
  @Prop({ type: String, required: true, enum: PAYMENT_PROVIDERS })
  provider: PaymentProviderName;

  /** Stripe PaymentIntent id, or the mock payment id. null until the provider answered. */
  @Prop({ type: String, default: null })
  paymentIntentId: string | null;

  @Prop({ type: String, required: true, enum: PAYMENT_STATUSES, default: 'pending' })
  status: PaymentStatus;

  @Prop({ type: Date, default: null })
  paidAt: Date | null;

  /**
   * `manual_required` once money must go back (cancelled by an admin, or paid after the order
   * expired); an admin marks it `refunded` (Stripe refunds are M7). Older orders have no field.
   */
  @Prop({ type: String, enum: REFUND_STATUSES, default: 'none' })
  refundStatus?: RefundStatus;

  /**
   * (M7) The order expired by a lazy release (ReservationsService) while its payment was still open
   * at the provider: the payment is cancelled right after, or by the next expiry run if that failed.
   */
  @Prop({ type: Boolean })
  providerCancelPending?: boolean;

  /** (M7.1) Set at checkout, or on the first GET of an older order; not read once it is paid. */
  @Prop({ type: OrderPaymentQrSchema, default: undefined })
  qr?: OrderPaymentQr | null;
}
const OrderPaymentSchema = SchemaFactory.createForClass(OrderPayment);

/** Who moved the order: the customer (checkout), the payment provider, the expiry job, an admin. */
export type StatusActor = 'customer' | 'payment' | 'system' | `admin:${string}`;

@Schema({ _id: false })
export class StatusHistoryEntry {
  @Prop({ type: String, required: true, enum: ORDER_STATUSES })
  status: OrderStatus;

  @Prop({ type: Date, required: true })
  at: Date;

  @Prop({ type: String, required: true })
  by: StatusActor;

  /** `revert`: an admin stepped the order back to `status` (M5.1). Absent on older entries. */
  @Prop({ type: String, enum: STATUS_ENTRY_TYPES, default: 'change' })
  type?: StatusEntryType;

  /** Why (an admin's cancel or revert reason). */
  @Prop({ type: String, default: null })
  note?: string | null;
}
const StatusHistoryEntrySchema = SchemaFactory.createForClass(StatusHistoryEntry);

@Schema({ collection: 'orders', timestamps: true })
export class Order {
  @Prop({ type: String, required: true, unique: true })
  orderNo: string;

  @Prop({ type: Types.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: ORDER_STATUSES })
  status: OrderStatus;

  @Prop({ type: [OrderStemEntrySchema], required: true })
  stems: OrderStemEntry[];

  @Prop({ type: [LotAllocationEntrySchema], required: true })
  lotAllocations: LotAllocationEntry[];

  @Prop({ type: OrderOptionEntrySchema, required: true })
  paper: OrderOptionEntry;

  @Prop({ type: OrderOptionEntrySchema, required: true })
  ribbon: OrderOptionEntry;

  @Prop({ type: OrderPricingSchema, required: true })
  pricing: OrderPricing;

  @Prop({ type: OrderDeliverySchema, required: true })
  delivery: OrderDelivery;

  /**
   * Storage key of the snapshot (pending until paid, removed when the order expires): a local
   * `<folder>/<file>` or a Vercel Blob URL. Only the key is stored (M4.4); responses build the
   * image URL (SnapshotStorage.publicUrl), so it never carries a host such as localhost.
   */
  @Prop({ type: String, default: null })
  snapshotKey: string | null;

  @Prop({ type: Types.ObjectId, default: null })
  sourcePresetId: Types.ObjectId | null;

  @Prop({ type: OrderPaymentSchema, required: true })
  payment: OrderPayment;

  @Prop({ type: Date, required: true })
  reservationExpiresAt: Date;

  @Prop({ type: [StatusHistoryEntrySchema], required: true })
  statusHistory: StatusHistoryEntry[];

  /** Set when an admin cancels the order (M5). */
  @Prop({ type: String, default: null })
  cancelReason?: string | null;

  createdAt: Date;
  updatedAt: Date;
}

export type LeanOrder = Order & { _id: Types.ObjectId };
export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ status: 1, reservationExpiresAt: 1 });
OrderSchema.index({ 'payment.paymentIntentId': 1 }, { sparse: true });
// Back office (M5): the orders list (by delivery date), dashboard sales (by paid date).
OrderSchema.index({ 'delivery.date': 1, status: 1 });
OrderSchema.index({ 'payment.paidAt': 1 });

/** Per-day order counters: `_id` = `orderNo:YYYYMMDD`. */
@Schema({ collection: 'counters', versionKey: false })
export class Counter {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: Number, required: true, default: 0 })
  seq: number;
}
export const CounterSchema = SchemaFactory.createForClass(Counter);

/** Payment events already applied (Stripe event ids, mock outcomes): webhooks are idempotent. */
@Schema({ collection: 'processedEvents', versionKey: false })
export class ProcessedEvent {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true })
  type: string;

  @Prop({ type: Date, required: true })
  processedAt: Date;
}
export const ProcessedEventSchema = SchemaFactory.createForClass(ProcessedEvent);
