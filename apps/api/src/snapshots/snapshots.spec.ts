import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SNAPSHOT_MAX_BYTES } from '@bloom-builder/shared';
import {
  CloudinarySnapshotStorage,
  cloudinarySignature,
  parseCloudinaryUrl,
} from './cloudinary-snapshot.storage';
import { LocalSnapshotStorage } from './local-snapshot.storage';
import { decodeSnapshot } from './png';

function pngBytes(width: number, height: number, extra = 0): Buffer {
  const buf = Buffer.alloc(33 + extra);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}
const dataUrl = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
const NAME = `${'a'.repeat(24)}-${'0123456789abcdef'}`;

describe('decodeSnapshot', () => {
  it('accepts a PNG up to 800×800 and reports its size', () => {
    expect(decodeSnapshot(dataUrl(pngBytes(800, 800)))).toMatchObject({ width: 800, height: 800 });
    expect(decodeSnapshot(dataUrl(pngBytes(400, 300)))).toMatchObject({ width: 400, height: 300 });
  });

  it('rejects larger images, other formats and oversized files', () => {
    expect(decodeSnapshot(dataUrl(pngBytes(801, 800)))).toBeNull();
    expect(decodeSnapshot(dataUrl(pngBytes(0, 10)))).toBeNull();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array<number>(40).fill(0)]);
    expect(decodeSnapshot(dataUrl(jpeg))).toBeNull();
    expect(
      decodeSnapshot(`data:image/jpeg;base64,${pngBytes(10, 10).toString('base64')}`),
    ).toBeNull();
    expect(decodeSnapshot(dataUrl(pngBytes(10, 10, SNAPSHOT_MAX_BYTES)))).toBeNull();
  });
});

describe('LocalSnapshotStorage', () => {
  let dir: string;
  let storage: LocalSnapshotStorage;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'snap-'));
    storage = new LocalSnapshotStorage(dir, 'http://localhost:4000');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('saves pending, moves to orders when paid, removes', async () => {
    const png = pngBytes(10, 10);
    const pending = await storage.savePending(NAME, png);
    expect(pending).toEqual({
      key: `pending/${NAME}.png`,
      url: `http://localhost:4000/snapshots/pending/${NAME}.png`,
    });
    expect(readFileSync(join(dir, 'pending', `${NAME}.png`))).toEqual(png);

    const permanent = await storage.makePermanent(pending.key);
    expect(permanent.key).toBe(`orders/${NAME}.png`);
    expect(existsSync(join(dir, 'pending', `${NAME}.png`))).toBe(false);
    expect(existsSync(join(dir, 'orders', `${NAME}.png`))).toBe(true);
    expect(await storage.makePermanent(permanent.key)).toEqual(permanent); // idempotent

    await storage.remove(permanent.key);
    expect(existsSync(join(dir, 'orders', `${NAME}.png`))).toBe(false);
    await storage.remove(permanent.key); // already gone: fine
  });

  it('serves only its own folders and names (no path traversal)', () => {
    expect(storage.pathOf('orders', `${NAME}.png`)).toBe(join(dir, 'orders', `${NAME}.png`));
    expect(storage.pathOf('..', `${NAME}.png`)).toBeNull();
    expect(storage.pathOf('orders', '..%2F..%2Fsecret.png')).toBeNull();
    expect(storage.pathOf('orders', `${NAME}.jpg`)).toBeNull();
  });

  it('refuses names that are not order id + random suffix', async () => {
    await expect(storage.savePending('../../evil', pngBytes(1, 1))).rejects.toThrow();
  });
});

describe('Cloudinary', () => {
  it('parses CLOUDINARY_URL', () => {
    expect(parseCloudinaryUrl('cloudinary://123456:s3cr%40t@my-cloud')).toEqual({
      apiKey: '123456',
      apiSecret: 's3cr@t',
      cloudName: 'my-cloud',
    });
    expect(() => parseCloudinaryUrl('https://example.com')).toThrow();
  });

  it('signs sorted parameters + secret with SHA-1', () => {
    const sig = cloudinarySignature({ timestamp: 1315060510, public_id: 'sample_image' }, 'abcd');
    expect(sig).toBe(
      createHash('sha1').update('public_id=sample_image&timestamp=1315060510abcd').digest('hex'),
    );
  });

  it('uploads pending snapshots and renames them when paid', async () => {
    const calls: { url: string; form: Record<string, string> }[] = [];
    const fetchFn = ((url: string, init: { body: FormData }) => {
      const form = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, String(v)]));
      calls.push({ url, form });
      const id = form.to_public_id ?? form.public_id ?? '';
      return Promise.resolve(
        new Response(JSON.stringify({ public_id: id, secure_url: `https://res/${id}.png` })),
      );
    }) as unknown as typeof fetch;
    const storage = new CloudinarySnapshotStorage('cloudinary://key:secret@demo', fetchFn);

    const pending = await storage.savePending(NAME, pngBytes(5, 5));
    expect(pending.key).toBe(`bloom-builder/pending/${NAME}`);
    expect(calls[0]!.url).toBe('https://api.cloudinary.com/v1_1/demo/image/upload');
    expect(calls[0]!.form).toMatchObject({ api_key: 'key', public_id: pending.key });
    expect(calls[0]!.form.file).toMatch(/^data:image\/png;base64,/);
    expect(calls[0]!.form.signature).toBe(
      cloudinarySignature(
        { public_id: pending.key, overwrite: 'false', timestamp: Number(calls[0]!.form.timestamp) },
        'secret',
      ),
    );

    const paid = await storage.makePermanent(pending.key);
    expect(paid).toEqual({
      key: `bloom-builder/orders/${NAME}`,
      url: `https://res/bloom-builder/orders/${NAME}.png`,
    });
    expect(calls[1]!.url).toMatch(/\/image\/rename$/);

    await storage.remove(paid.key);
    expect(calls[2]!.url).toMatch(/\/image\/destroy$/);
  });
});
