export const SNAPSHOT_STORAGE = Symbol('SNAPSHOT_STORAGE');

export interface StoredSnapshot {
  /** Storage-specific key (local path or Cloudinary public id), kept on the order. */
  key: string;
  /** Public URL of the image. */
  url: string;
}

/**
 * Bouquet snapshots (docs/SPEC.md §0 Snapshot, §6): saved as pending at checkout, made permanent
 * when the order is paid, removed when it expires. Cloudinary when CLOUDINARY_URL is set, the
 * local disk otherwise (development only).
 */
export interface SnapshotStorage {
  /** `name` is unique per order and unguessable (order id + random suffix). */
  savePending(name: string, png: Buffer): Promise<StoredSnapshot>;
  makePermanent(key: string): Promise<StoredSnapshot>;
  remove(key: string): Promise<void>;
}

/** Order id + 16 random hex characters, so a snapshot URL cannot be guessed from the order id. */
export const SNAPSHOT_NAME = /^[a-f\d]{24}-[a-f\d]{16}$/;
