import type { SnapshotImage } from './image';

export const SNAPSHOT_STORAGE = Symbol('SNAPSHOT_STORAGE');

/**
 * Bouquet snapshots (docs/SPEC.md §0 Snapshot, §6): saved at checkout, kept when the order is paid,
 * removed when it expires. Vercel Blob when BLOB_READ_WRITE_TOKEN is set, the local disk otherwise
 * (development only).
 *
 * The order keeps only the storage key (M4.4). The image URL is built for each response by
 * `publicUrl`, so a locally stored snapshot is linked on the api origin the client is calling —
 * `http://localhost:4000` on this computer, `http://<LAN IP>:4000` on a phone — instead of a host
 * frozen into the order when it was created.
 */
export interface SnapshotStorage {
  /** `name` is unique per order and unguessable (order id + random suffix). Returns the key. */
  savePending(
    name: string,
    image: Pick<SnapshotImage, 'bytes' | 'format' | 'contentType'>,
  ): Promise<string>;
  /** The order was paid: the snapshot is kept for good. Returns its (possibly new) key. */
  makePermanent(key: string): Promise<string>;
  remove(key: string): Promise<void>;
  /**
   * The image URL for a key, or null when the key is not one of this storage's.
   * `apiOrigin` = scheme + host of the request being answered (e.g. `http://192.168.1.20:4000`).
   */
  publicUrl(key: string, apiOrigin: string): string | null;
}

/** Order id + 16 random hex characters, so a snapshot URL cannot be guessed from the order id. */
export const SNAPSHOT_NAME = /^[a-f\d]{24}-[a-f\d]{16}$/;

/**
 * The storage refused a snapshot for a reason an operator must fix (e.g. a Vercel Blob store with
 * Private access). Checkout answers 503 SNAPSHOT_STORAGE_UNAVAILABLE and logs `hint`.
 */
export class SnapshotStorageError extends Error {
  constructor(
    message: string,
    readonly hint: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'SnapshotStorageError';
  }
}
