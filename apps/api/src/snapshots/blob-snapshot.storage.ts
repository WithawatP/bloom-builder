import { del, put } from '@vercel/blob';
import type { SnapshotImage } from './image';
import { SNAPSHOT_NAME, type SnapshotStorage, SnapshotStorageError } from './snapshot-storage';

/** The two @vercel/blob calls used (injectable for tests). */
export interface BlobClient {
  put: typeof put;
  del: typeof del;
}

export const BLOB_PREFIX = 'snapshots/';

/** What to do when the store is not public (logged by checkout, docs/DEPLOY.md §5). */
export const BLOB_PRIVATE_HINT =
  'The Vercel Blob store must have Access: Public, and access cannot be changed after the store ' +
  'is created. Create a new Blob store with Access: Public, connect it to the api project (this ' +
  'replaces BLOB_READ_WRITE_TOKEN), disconnect the old one and redeploy (docs/DEPLOY.md §5).';

const BLOB_FAILED_HINT =
  'Check BLOB_READ_WRITE_TOKEN and the Blob store in the Vercel dashboard (docs/DEPLOY.md §5).';

const PUBLIC_BLOB_URL = /^https:\/\/[a-z\d-]+\.public\.blob\.vercel-storage\.com\/snapshots\//i;

/**
 * Snapshots on Vercel Blob (public store). One `put` per checkout and nothing else while the order
 * lives: whether a snapshot is pending or permanent is the order's status in MongoDB, so paying
 * does not copy/move the file (Hobby: 2,000 advanced operations a month — put/copy/list count,
 * del does not). An expired order's file is deleted. Keys are the blob URLs: a public blob URL is
 * the same from every device, and `del` takes it as is.
 */
export class BlobSnapshotStorage implements SnapshotStorage {
  constructor(
    private readonly token: string,
    private readonly client: BlobClient = { put, del },
  ) {}

  async savePending(
    name: string,
    image: Pick<SnapshotImage, 'bytes' | 'format' | 'contentType'>,
  ): Promise<string> {
    if (!SNAPSHOT_NAME.test(name)) throw new Error(`Invalid snapshot name ${name}`);
    let url: string;
    try {
      const blob = await this.client.put(`${BLOB_PREFIX}${name}.${image.format}`, image.bytes, {
        access: 'public',
        token: this.token,
        contentType: image.contentType,
        addRandomSuffix: false, // the name already ends in 16 random hex characters
        allowOverwrite: false,
      });
      url = blob.url;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // A private store refuses public files; the SDK passes Vercel's message on.
      throw new SnapshotStorageError(
        `Vercel Blob put failed: ${message}`,
        /private/i.test(message) ? BLOB_PRIVATE_HINT : BLOB_FAILED_HINT,
        { cause: err },
      );
    }
    if (!PUBLIC_BLOB_URL.test(url)) {
      // Saved, but not where a customer's browser can load it.
      throw new SnapshotStorageError(
        `Vercel Blob gave a non-public URL (${url})`,
        BLOB_PRIVATE_HINT,
      );
    }
    return url;
  }

  /** No storage operation: the file stays where it is (see the class comment). */
  makePermanent(key: string): Promise<string> {
    return Promise.resolve(key);
  }

  /** The key is the public blob URL; anything else (e.g. a local key) has no URL here. */
  publicUrl(key: string): string | null {
    return PUBLIC_BLOB_URL.test(key) ? key : null;
  }

  async remove(key: string): Promise<void> {
    await this.client.del(key, { token: this.token });
  }
}
