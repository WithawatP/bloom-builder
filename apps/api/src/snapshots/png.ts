import { SNAPSHOT_MAX_BYTES, SNAPSHOT_SIZE_PX } from '@bloom-builder/shared';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DATA_URL_PREFIX = 'data:image/png;base64,';

export interface DecodedPng {
  bytes: Buffer;
  width: number;
  height: number;
}

/**
 * Decodes a bouquet snapshot (PNG data URL) and checks it really is a PNG of at most
 * SNAPSHOT_SIZE_PX × SNAPSHOT_SIZE_PX and SNAPSHOT_MAX_BYTES. Returns null otherwise.
 * Reads the size from the IHDR chunk, which the PNG format requires to come first.
 */
export function decodeSnapshot(dataUrl: string): DecodedPng | null {
  if (!dataUrl.startsWith(DATA_URL_PREFIX)) return null;
  const bytes = Buffer.from(dataUrl.slice(DATA_URL_PREFIX.length), 'base64');
  if (bytes.length < 24 || bytes.length > SNAPSHOT_MAX_BYTES) return null;
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width < 1 || height < 1 || width > SNAPSHOT_SIZE_PX || height > SNAPSHOT_SIZE_PX) {
    return null;
  }
  return { bytes, width, height };
}
