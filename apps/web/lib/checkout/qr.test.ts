import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { QR_QUIET_ZONE, qrMatrix, qrPath } from './qr';

/** Paints the matrix like the page does (ink on cloud, quiet zone) and reads it back with jsQR. */
function decode(text: string, scale = 6): string | null {
  const matrix = qrMatrix(text);
  const side = (matrix.size + QR_QUIET_ZONE * 2) * scale;
  const ink = [0x4a, 0x32, 0x26]; // themeColors.ink
  const cloud = [0xfd, 0xfa, 0xf5]; // themeColors.cloud
  const data = new Uint8ClampedArray(side * side * 4);
  for (let py = 0; py < side; py++) {
    for (let px = 0; px < side; px++) {
      const x = Math.floor(px / scale) - QR_QUIET_ZONE;
      const y = Math.floor(py / scale) - QR_QUIET_ZONE;
      const dark = x >= 0 && y >= 0 && x < matrix.size && y < matrix.size && matrix.isDark(x, y);
      const [r, g, b] = dark ? ink : cloud;
      data.set([r!, g!, b!, 255], (py * side + px) * 4);
    }
  }
  return jsQR(data, side, side)?.data ?? null;
}

describe('qr (test-mode QR drawn by the web)', () => {
  it('a Stripe hosted instructions URL reads back exactly in theme colours', () => {
    const url =
      'https://payments.stripe.com/promptpay/instructions/CAQQARoXChVhY2N0XzFQeDhqRDJlWjMxdlN0aFMoxZ2nygYyBnN0cmlwZQ';
    expect(decode(url)).toBe(url);
  });

  it('the mock test page URL reads back too', () => {
    const url = `http://192.168.1.20:4000/payments/mock/mock_${'a1'.repeat(12)}/scan`;
    expect(decode(url)).toBe(url);
  });

  it('the path draws one square per dark module, inside the quiet zone', () => {
    const matrix = qrMatrix('hello');
    let dark = 0;
    for (let y = 0; y < matrix.size; y++)
      for (let x = 0; x < matrix.size; x++) if (matrix.isDark(x, y)) dark++;
    const d = qrPath(matrix);
    expect(d.match(/M/g)).toHaveLength(dark);
    expect(d.startsWith(`M${QR_QUIET_ZONE} ${QR_QUIET_ZONE}h1`)).toBe(true); // finder corner
  });
});
