import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SNAPSHOT_MAX_BYTES } from '@bloom-builder/shared';
import { BLOB_PRIVATE_HINT, type BlobClient, BlobSnapshotStorage } from './blob-snapshot.storage';
import { decodeSnapshot } from './image';
import { LocalSnapshotStorage } from './local-snapshot.storage';
import { SnapshotStorageError } from './snapshot-storage';

function pngBytes(width: number, height: number, extra = 0): Buffer {
  const buf = Buffer.alloc(33 + extra);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

/** RIFF/WEBP header with a first chunk of the given kind and size, padded to 40 bytes. */
function webpBytes(kind: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): Buffer {
  const buf = Buffer.alloc(40);
  buf.write('RIFF', 0, 'latin1');
  buf.writeUInt32LE(32, 4);
  buf.write('WEBP', 8, 'latin1');
  buf.write(kind, 12, 'latin1');
  if (kind === 'VP8 ') {
    buf.set([0x9d, 0x01, 0x2a], 23);
    buf.writeUInt16LE(width, 26);
    buf.writeUInt16LE(height, 28);
  } else if (kind === 'VP8L') {
    buf[20] = 0x2f;
    buf.writeUInt32LE(((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14), 21);
  } else {
    buf.writeUIntLE(width - 1, 24, 3);
    buf.writeUIntLE(height - 1, 27, 3);
  }
  return buf;
}

const dataUrl = (b: Buffer, type = 'png') => `data:image/${type};base64,${b.toString('base64')}`;
const NAME = `${'a'.repeat(24)}-${'0123456789abcdef'}`;

describe('decodeSnapshot', () => {
  it('accepts a PNG up to 800×800 and reports its size', () => {
    expect(decodeSnapshot(dataUrl(pngBytes(800, 800)))).toMatchObject({
      width: 800,
      height: 800,
      format: 'png',
      contentType: 'image/png',
    });
    expect(decodeSnapshot(dataUrl(pngBytes(400, 300)))).toMatchObject({ width: 400, height: 300 });
  });

  it('reads the size of lossy, lossless and extended WebP', () => {
    for (const kind of ['VP8 ', 'VP8L', 'VP8X'] as const) {
      expect(decodeSnapshot(dataUrl(webpBytes(kind, 800, 640), 'webp'))).toMatchObject({
        width: 800,
        height: 640,
        format: 'webp',
        contentType: 'image/webp',
      });
      expect(decodeSnapshot(dataUrl(webpBytes(kind, 801, 640), 'webp'))).toBeNull();
    }
  });

  it('rejects larger images, mislabelled or other formats and oversized files', () => {
    expect(decodeSnapshot(dataUrl(pngBytes(801, 800)))).toBeNull();
    expect(decodeSnapshot(dataUrl(pngBytes(0, 10)))).toBeNull();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array<number>(40).fill(0)]);
    expect(decodeSnapshot(dataUrl(jpeg))).toBeNull();
    expect(decodeSnapshot(dataUrl(pngBytes(10, 10), 'jpeg'))).toBeNull();
    // The bytes must match the declared type.
    expect(decodeSnapshot(dataUrl(pngBytes(10, 10), 'webp'))).toBeNull();
    expect(decodeSnapshot(dataUrl(webpBytes('VP8 ', 10, 10), 'png'))).toBeNull();
    expect(decodeSnapshot(dataUrl(pngBytes(10, 10, SNAPSHOT_MAX_BYTES)))).toBeNull();
  });
});

describe('LocalSnapshotStorage', () => {
  let dir: string;
  let storage: LocalSnapshotStorage;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'snap-'));
    storage = new LocalSnapshotStorage(dir);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('saves pending, moves to orders when paid, removes', async () => {
    const bytes = webpBytes('VP8 ', 10, 10);
    const pending = await storage.savePending(NAME, { bytes, format: 'webp' });
    expect(pending).toBe(`pending/${NAME}.webp`);
    expect(readFileSync(join(dir, 'pending', `${NAME}.webp`))).toEqual(bytes);

    const permanent = await storage.makePermanent(pending);
    expect(permanent).toBe(`orders/${NAME}.webp`);
    expect(existsSync(join(dir, 'pending', `${NAME}.webp`))).toBe(false);
    expect(existsSync(join(dir, 'orders', `${NAME}.webp`))).toBe(true);
    expect(await storage.makePermanent(permanent)).toBe(permanent); // idempotent

    await storage.remove(permanent);
    expect(existsSync(join(dir, 'orders', `${NAME}.webp`))).toBe(false);
    await storage.remove(permanent); // already gone: fine
  });

  it('links a key on the api origin of the request, never a stored host (M4.4)', () => {
    const key = `orders/${NAME}.webp`;
    expect(storage.publicUrl(key, 'http://localhost:4000')).toBe(
      `http://localhost:4000/snapshots/${key}`,
    );
    expect(storage.publicUrl(key, 'http://192.168.1.20:4000')).toBe(
      `http://192.168.1.20:4000/snapshots/${key}`,
    );
    // Not a key of ours (an old full URL, a path trick): no link.
    expect(storage.publicUrl(`http://localhost:4000/snapshots/${key}`, 'http://x')).toBeNull();
    expect(storage.publicUrl(`orders/../${NAME}.webp`, 'http://x')).toBeNull();
  });

  it('keeps PNG snapshots as .png', async () => {
    const stored = await storage.savePending(NAME, { bytes: pngBytes(1, 1), format: 'png' });
    expect(stored).toBe(`pending/${NAME}.png`);
  });

  it('serves only its own folders and names (no path traversal)', () => {
    expect(storage.pathOf('orders', `${NAME}.webp`)).toBe(join(dir, 'orders', `${NAME}.webp`));
    expect(storage.pathOf('orders', `${NAME}.png`)).toBe(join(dir, 'orders', `${NAME}.png`));
    expect(storage.pathOf('..', `${NAME}.png`)).toBeNull();
    expect(storage.pathOf('orders', '..%2F..%2Fsecret.png')).toBeNull();
    expect(storage.pathOf('orders', `${NAME}.jpg`)).toBeNull();
  });

  it('refuses names that are not order id + random suffix', async () => {
    await expect(
      storage.savePending('../../evil', { bytes: pngBytes(1, 1), format: 'png' }),
    ).rejects.toThrow();
  });
});

describe('BlobSnapshotStorage', () => {
  function fakeClient() {
    const calls: { op: 'put' | 'del'; args: unknown[] }[] = [];
    const client = {
      put: (pathname: string, ...rest: unknown[]) => {
        calls.push({ op: 'put', args: [pathname, ...rest] });
        return Promise.resolve({ url: `https://store.public.blob.vercel-storage.com/${pathname}` });
      },
      del: (...args: unknown[]) => {
        calls.push({ op: 'del', args });
        return Promise.resolve();
      },
    } as unknown as BlobClient;
    return { client, calls };
  }

  it('puts one public file per checkout, keeps it in place when paid, deletes it on expiry', async () => {
    const { client, calls } = fakeClient();
    const storage = new BlobSnapshotStorage('vercel_blob_rw_store_secret', client);
    const bytes = webpBytes('VP8 ', 10, 10);

    const pending = await storage.savePending(NAME, {
      bytes,
      format: 'webp',
      contentType: 'image/webp',
    });
    const url = `https://store.public.blob.vercel-storage.com/snapshots/${NAME}.webp`;
    expect(pending).toBe(url);
    expect(storage.publicUrl(pending)).toBe(url);
    expect(storage.publicUrl(`pending/${NAME}.webp`)).toBeNull();
    expect(calls).toEqual([
      {
        op: 'put',
        args: [
          `snapshots/${NAME}.webp`,
          bytes,
          {
            access: 'public',
            token: 'vercel_blob_rw_store_secret',
            contentType: 'image/webp',
            addRandomSuffix: false,
            allowOverwrite: false,
          },
        ],
      },
    ]);

    // Paid: no storage operation at all (Hobby quota).
    expect(await storage.makePermanent(pending)).toBe(pending);
    expect(calls).toHaveLength(1);

    await storage.remove(pending);
    expect(calls[1]).toEqual({ op: 'del', args: [url, { token: 'vercel_blob_rw_store_secret' }] });
  });

  it('a private store (refused put, or a non-public URL) is a SnapshotStorageError with the fix', async () => {
    const image = { bytes: pngBytes(1, 1), format: 'png' as const, contentType: 'image/png' };
    const refusing = {
      put: () =>
        Promise.reject(new Error('Vercel Blob: Cannot use public access on a private store')),
      del: () => Promise.resolve(),
    } as unknown as BlobClient;
    const err = await new BlobSnapshotStorage('t', refusing)
      .savePending(NAME, image)
      .catch((e) => e);
    expect(err).toBeInstanceOf(SnapshotStorageError);
    expect((err as SnapshotStorageError).hint).toBe(BLOB_PRIVATE_HINT);

    const privateUrl = {
      put: (p: string) =>
        Promise.resolve({ url: `https://store.private.blob.vercel-storage.com/${p}` }),
      del: () => Promise.resolve(),
    } as unknown as BlobClient;
    await expect(new BlobSnapshotStorage('t', privateUrl).savePending(NAME, image)).rejects.toThrow(
      SnapshotStorageError,
    );

    const down = {
      put: () => Promise.reject(new Error('Vercel Blob: The store does not exist')),
      del: () => Promise.resolve(),
    } as unknown as BlobClient;
    const other = await new BlobSnapshotStorage('t', down).savePending(NAME, image).catch((e) => e);
    expect((other as SnapshotStorageError).hint).not.toBe(BLOB_PRIVATE_HINT);
  });

  it('refuses names that are not order id + random suffix', async () => {
    const storage = new BlobSnapshotStorage('t', fakeClient().client);
    await expect(
      storage.savePending('../x', {
        bytes: pngBytes(1, 1),
        format: 'png',
        contentType: 'image/png',
      }),
    ).rejects.toThrow();
  });
});
