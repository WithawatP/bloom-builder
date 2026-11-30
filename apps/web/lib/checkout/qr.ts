// QR codes drawn by the web (M7.1): in test mode the order page shows a QR of the provider's test
// page instead of Stripe's test QR, which a banking app or camera cannot use. `qrcode` only
// computes the modules; the page draws them as SVG in theme colours (PaymentPanel.tsx).
import { create } from 'qrcode';

/** Light modules around the code; the QR spec asks for 4. */
export const QR_QUIET_ZONE = 4;

export interface QrMatrix {
  /** Modules per side, without the quiet zone. */
  size: number;
  isDark: (x: number, y: number) => boolean;
}

/** Error correction M: a URL of ~100 characters stays a small, easy-to-scan code. */
export function qrMatrix(text: string): QrMatrix {
  const { modules } = create(text, { errorCorrectionLevel: 'M' });
  return { size: modules.size, isDark: (x, y) => modules.get(y, x) === 1 };
}

/** One SVG path of every dark module (1×1 squares), offset by the quiet zone. */
export function qrPath({ size, isDark }: QrMatrix): string {
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isDark(x, y)) d += `M${x + QR_QUIET_ZONE} ${y + QR_QUIET_ZONE}h1v1h-1z`;
    }
  }
  return d;
}
