import { del, put } from '@vercel/blob';
import type { SnapshotImage } from './image';
import { SNAPSHOT_NAME, type SnapshotStorage } from './snapshot-storage';

/** The two @vercel/blob calls used (injectable for tests). */
export interface BlobClient {
  put: typeof put;
  del: typeof del;
}

export const BLOB_PREFIX = 'snapshots/';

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
    const blob = await this.client.put(`${BLOB_PREFIX}${name}.${image.format}`, image.bytes, {
      access: 'public',
      token: this.token,
      contentType: image.contentType,
      addRandomSuffix: false, // the name already ends in 16 random hex characters
      allowOverwrite: false,
    });
    return blob.url;
  }

  /** No storage operation: the file stays where it is (see the class comment). */
  makePermanent(key: string): Promise<string> {
    return Promise.resolve(key);
  }

  /** The key is the public blob URL; anything else (e.g. a local key) has no URL here. */
  publicUrl(key: string): string | null {
    return /^https:\/\/[a-z\d-]+\.public\.blob\.vercel-storage\.com\/snapshots\//i.test(key)
      ? key
      : null;
  }

  async remove(key: string): Promise<void> {
    await this.client.del(key, { token: this.token });
  }
}
