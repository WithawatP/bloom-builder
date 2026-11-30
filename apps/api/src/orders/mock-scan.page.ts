import { BRAND_NAME, type OrderStatus, themeColors, themeShadows } from '@bloom-builder/shared';
import type { PaymentOutcome } from './order-payments.service';

/**
 * The mock provider's test page (M7.1), the stand-in for Stripe's hosted PromptPay test page: what
 * a phone camera opens from the order page's test QR. Development and tests only, never shown to a
 * customer of the live shop, so its few words are written in Thai and English side by side (like
 * Stripe's, it is not part of the web app and next-intl does not reach it).
 */
export function mockScanPage({
  order,
  outcome,
}: {
  order: { orderNo: string; status: OrderStatus; pricing: { totalSatang: number } };
  /** Just settled by this page's form; null when only looking. */
  outcome: PaymentOutcome | null;
}): string {
  const baht = (order.pricing.totalSatang / 100).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const waiting = order.status === 'pending_payment';
  const result = waiting
    ? ''
    : order.status === 'expired'
      ? outcome === 'failed'
        ? '<p class="note bad" role="status">จำลองจ่ายล้มเหลวแล้ว · Payment failed (simulated)</p>'
        : '<p class="note bad" role="status">คำสั่งซื้อนี้หมดเวลาแล้ว · This order has expired</p>'
      : '<p class="note ok" role="status">จำลองจ่ายสำเร็จแล้ว กลับไปดูหน้าคำสั่งซื้อได้เลย · Paid (simulated) — go back to the order page</p>';
  const c = themeColors;
  return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${BRAND_NAME} · Test PromptPay</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: ${c.background};
    color: ${c.ink}; font-family: Lexend, Mitr, system-ui, sans-serif; padding: 16px; box-sizing: border-box; }
  main { width: 100%; max-width: 360px; background: ${c.cloud}; border-radius: 28px; padding: 24px;
    box-shadow: ${themeShadows.md}, ${themeShadows.lift}; display: flex; flex-direction: column; gap: 12px; }
  .badge { align-self: flex-start; background: ${c.peach}; border-radius: 999px; padding: 4px 12px; font-size: 13px; }
  h1 { font-size: 20px; font-weight: 500; margin: 0; }
  .muted { color: ${c.muted}; font-size: 14px; margin: 0; }
  .amount { font-size: 30px; font-weight: 500; color: ${c.price}; margin: 0; font-variant-numeric: tabular-nums; }
  form { display: flex; flex-direction: column; gap: 8px; margin: 0; }
  button { min-height: 48px; border-radius: 999px; font: inherit; font-size: 16px; cursor: pointer;
    border: 1px solid ${c.line}; background: ${c.cloud}; color: ${c.ink}; }
  button.primary { background: ${c.ink}; color: ${c.cloud}; border-color: ${c.ink}; }
  .note { margin: 0; padding: 10px 14px; border-radius: 18px; background: ${c['cloud-2']}; font-size: 14px; }
  .ok { color: ${c['olive-text']}; } .bad { color: ${c.danger}; }
</style>
</head>
<body>
<main>
  <span class="badge">โหมดทดสอบ · Test mode</span>
  <h1>PromptPay · ${BRAND_NAME}</h1>
  <p class="muted">${order.orderNo}</p>
  <p class="amount">฿${baht}</p>
  ${
    waiting
      ? `<p class="muted">ไม่มีการตัดเงินจริง เลือกผลการจ่าย · No money moves. Choose an outcome.</p>
  <form method="post">
    <button class="primary" type="submit" name="outcome" value="succeed">จำลองจ่ายสำเร็จ · Simulate a successful payment</button>
    <button type="submit" name="outcome" value="fail">จำลองจ่ายล้มเหลว · Simulate a failed payment</button>
  </form>`
      : result
  }
</main>
</body>
</html>`;
}
