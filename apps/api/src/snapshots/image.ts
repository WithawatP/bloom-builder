import { SNAPSHOT_MAX_BYTES, SNAPSHOT_SIZE_PX } from '@bloom-builder/shared';

export type SnapshotFormat = 'webp' | 'png';

export interface SnapshotImage {
  bytes: Buffer;
  format: SnapshotFormat;
  /** `image/webp` | `image/png`. */
  contentType: string;
  width: number;
  height: number;
}

const DATA_URL = /^data:image\/(webp|png);base64,/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Decodes a bouquet snapshot (WebP or PNG data URL, SPEC §6) and checks it really is that format,
 * at most SNAPSHOT_SIZE_PX × SNAPSHOT_SIZE_PX and SNAPSHOT_MAX_BYTES. Returns null otherwise.
 * The size comes from the header (PNG: IHDR; WebP: the VP8 / VP8L / VP8X chunk), so the image is
 * never fully decoded.
 */
export function decodeSnapshot(dataUrl: string): SnapshotImage | null {
  const match = DATA_URL.exec(dataUrl);
  if (!match) return null;
  const format = match[1] as SnapshotFormat;
  const bytes = Buffer.from(dataUrl.slice(match[0].length), 'base64');
  if (bytes.length < 30 || bytes.length > SNAPSHOT_MAX_BYTES) return null;
  const size = format === 'png' ? pngSize(bytes) : webpSize(bytes);
  if (!size) return null;
  const { width, height } = size;
  if (width < 1 || height < 1 || width > SNAPSHOT_SIZE_PX || height > SNAPSHOT_SIZE_PX) {
    return null;
  }
  return { bytes, format, contentType: `image/${format}`, width, height };
}

/** PNG: the IHDR chunk must come first, right after the signature. */
function pngSize(b: Buffer): { width: number; height: number } | null {
  if (!b.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (b.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** WebP: RIFF container, then a lossy (VP8), lossless (VP8L) or extended (VP8X) first chunk. */
function webpSize(b: Buffer): { width: number; height: number } | null {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') {
    return null;
  }
  const chunk = b.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') {
    // Frame tag (3 bytes) at 20, start code 9d 01 2a at 23, then 14-bit width and height.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    // Signature 0x2f at 20, then width-1 and height-1 in 14 bits each.
    if (b[20] !== 0x2f) return null;
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    // Flags (4 bytes) at 20, then canvas width-1 and height-1 in 24 bits each.
    return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  }
  return null;
}
