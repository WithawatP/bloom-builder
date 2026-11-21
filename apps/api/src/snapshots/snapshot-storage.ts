import type { SnapshotImage } from './image';

export const SNAPSHOT_STORAGE = Symbol('SNAPSHOT_STORAGE');

export interface StoredSnapshot {
  /** Storage-specific key (local path or Blob URL), kept on the order. */
  key: string;
  /** Public URL of the image. */
  url: string;
}

/**
 * Bouquet snapshots (docs/SPEC.md §0 Snapshot, §6): saved at checkout, kept when the order is paid,
 * removed when it expires. Vercel Blob when BLOB_READ_WRITE_TOKEN is set, the local disk otherwise
 * (development only).
 */
export interface SnapshotStorage {
  /** `name` is unique per order and unguessable (order id + random suffix). */
  savePending(
    name: string,
    image: Pick<SnapshotImage, 'bytes' | 'format' | 'contentType'>,
  ): Promise<StoredSnapshot>;
  /** The order was paid: the snapshot is kept for good. */
  makePermanent(key: string): Promise<StoredSnapshot>;
  remove(key: string): Promise<void>;
}

/** Order id + 16 random hex characters, so a snapshot URL cannot be guessed from the order id. */
export const SNAPSHOT_NAME = /^[a-f\d]{24}-[a-f\d]{16}$/;
