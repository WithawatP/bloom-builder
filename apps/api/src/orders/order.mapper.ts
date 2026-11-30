import {
  customerStatusHistory,
  type Order as OrderDto,
  type OrderStatus,
  type OrderSummary,
  type PaymentQr,
} from '@bloom-builder/shared';
import type { Request } from 'express';
import type { ProviderQr } from '../payments/payment-provider';
import type { SnapshotStorage } from '../snapshots/snapshot-storage';
import type { LeanOrder } from './order.schema';

/** Builds a snapshot's image URL from its storage key for this response (null = none). */
export type SnapshotUrl = (key: string) => string | null;

/**
 * Snapshot URLs on the api origin this request came in on (M4.4): a phone that calls
 * http://<LAN IP>:4000 gets images from there, this computer from http://localhost:4000. Vercel
 * Blob URLs are the same everywhere.
 */
export function snapshotUrls(storage: SnapshotStorage, req: Request): SnapshotUrl {
  const origin = requestOrigin(req);
  return (key) => storage.publicUrl(key, origin);
}

/** The api origin this request came in on (`http://192.168.1.20:4000` from a phone on dev:lan). */
export function requestOrigin(req: Request): string {
  return `${req.protocol}://${req.get('host') ?? 'localhost'}`;
}

export interface PaymentQrContext {
  /** The provider's test mode (PaymentProvider.testMode): decides which QR the web draws. */
  testMode: boolean;
  /** Resolves a provider path (the mock's test page) against this request's origin. */
  origin: string;
  now: Date;
}

/**
 * The QR the order page shows (M7.1): only while the order waits for payment, its reservation is
 * running and the QR has not expired; null otherwise, and the page says why from the status.
 */
export function toPaymentQr(
  order: { status: OrderStatus; reservationExpiresAt: Date },
  qr: ProviderQr | null | undefined,
  ctx: PaymentQrContext,
): PaymentQr | null {
  if (order.status !== 'pending_payment' || !qr) return null;
  if (order.reservationExpiresAt <= ctx.now) return null;
  if (qr.expiresAt && qr.expiresAt <= ctx.now) return null;
  return {
    imageUrlPng: qr.imageUrlPng,
    imageUrlSvg: qr.imageUrlSvg,
    hostedInstructionsUrl: qr.hostedInstructionsUrl.startsWith('/')
      ? `${ctx.origin}${qr.hostedInstructionsUrl}`
      : qr.hostedInstructionsUrl,
    expiresAt: qr.expiresAt ? qr.expiresAt.toISOString() : null,
    testMode: ctx.testMode,
  };
}

/** No image once the order expired (its file is being removed) or when it never had one. */
export function snapshotImageUrl(o: LeanOrder, snapshotUrl: SnapshotUrl): string | null {
  if (!o.snapshotKey || o.status === 'expired') return null;
  return snapshotUrl(o.snapshotKey);
}

const text = (t: { th: string; en: string }) => ({ th: t.th, en: t.en });

/** `qr`: from toPaymentQr, for the customer's own order page; null everywhere else. */
export function toOrderDto(
  o: LeanOrder,
  snapshotUrl: SnapshotUrl,
  qr: PaymentQr | null = null,
): OrderDto {
  const a = o.delivery.address;
  return {
    id: o._id.toHexString(),
    orderNo: o.orderNo,
    status: o.status,
    stems: o.stems.map((s) => ({
      flowerId: s.flowerId.toHexString(),
      name: text(s.name),
      colorHex: s.colorHex,
      unitPriceSatang: s.unitPriceSatang,
      slot: s.slot,
    })),
    paper: {
      optionId: o.paper.optionId.toHexString(),
      name: text(o.paper.name),
      colorHex: o.paper.colorHex,
      priceSatang: o.paper.priceSatang,
    },
    ribbon: {
      optionId: o.ribbon.optionId.toHexString(),
      name: text(o.ribbon.name),
      colorHex: o.ribbon.colorHex,
      priceSatang: o.ribbon.priceSatang,
    },
    pricing: {
      stemsSatang: o.pricing.stemsSatang,
      paperSatang: o.pricing.paperSatang,
      ribbonSatang: o.pricing.ribbonSatang,
      arrangementSatang: o.pricing.arrangementSatang,
      deliverySatang: o.pricing.deliverySatang,
      totalSatang: o.pricing.totalSatang,
    },
    delivery: {
      address: {
        label: a.label,
        recipientName: a.recipientName,
        recipientPhone: a.recipientPhone,
        line1: a.line1,
        subdistrict: a.subdistrict,
        district: a.district,
        province: a.province,
        postcode: a.postcode,
        note: a.note ?? null,
      },
      date: o.delivery.date,
      slot: o.delivery.slot,
      cardMessage: o.delivery.cardMessage ?? null,
    },
    snapshotImageUrl: snapshotImageUrl(o, snapshotUrl),
    sourcePresetId: o.sourcePresetId ? o.sourcePresetId.toHexString() : null,
    payment: {
      provider: o.payment.provider,
      status: o.payment.status,
      paidAt: o.payment.paidAt ? o.payment.paidAt.toISOString() : null,
      qr,
    },
    reservationExpiresAt: o.reservationExpiresAt.toISOString(),
    // The customer's timeline follows the current status; reverts stay in the back office (M5.1).
    statusHistory: customerStatusHistory(o.statusHistory).map((h) => ({
      status: h.status,
      at: h.at.toISOString(),
    })),
    createdAt: o.createdAt.toISOString(),
  };
}

export function toOrderSummary(o: LeanOrder, snapshotUrl: SnapshotUrl): OrderSummary {
  return {
    id: o._id.toHexString(),
    orderNo: o.orderNo,
    status: o.status,
    deliveryDate: o.delivery.date,
    deliverySlot: o.delivery.slot,
    totalSatang: o.pricing.totalSatang,
    stemCount: o.stems.length,
    snapshotImageUrl: snapshotImageUrl(o, snapshotUrl),
    createdAt: o.createdAt.toISOString(),
  };
}
