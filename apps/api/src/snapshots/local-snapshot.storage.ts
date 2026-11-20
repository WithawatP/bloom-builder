import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SNAPSHOT_NAME, type SnapshotStorage, type StoredSnapshot } from './snapshot-storage';

export const LOCAL_SNAPSHOT_FOLDERS = ['pending', 'orders'] as const;
export type LocalSnapshotFolder = (typeof LOCAL_SNAPSHOT_FOLDERS)[number];

/**
 * Snapshots on the api's disk (SNAPSHOT_DIR, gitignored), served by SnapshotsController at
 * `/snapshots/<pending|orders>/<name>.png`. Development only — production requires Cloudinary.
 * Keys are `<folder>/<name>.png`.
 */
export class LocalSnapshotStorage implements SnapshotStorage {
  constructor(
    private readonly dir: string,
    private readonly publicBaseUrl: string,
  ) {}

  async savePending(name: string, png: Buffer): Promise<StoredSnapshot> {
    if (!SNAPSHOT_NAME.test(name)) throw new Error(`Invalid snapshot name ${name}`);
    await mkdir(join(this.dir, 'pending'), { recursive: true });
    await writeFile(join(this.dir, 'pending', `${name}.png`), png);
    return this.stored('pending', name);
  }

  async makePermanent(key: string): Promise<StoredSnapshot> {
    const { folder, name } = this.parse(key);
    if (folder === 'orders') return this.stored('orders', name);
    await mkdir(join(this.dir, 'orders'), { recursive: true });
    await rename(join(this.dir, 'pending', `${name}.png`), join(this.dir, 'orders', `${name}.png`));
    return this.stored('orders', name);
  }

  async remove(key: string): Promise<void> {
    const { folder, name } = this.parse(key);
    await rm(join(this.dir, folder, `${name}.png`), { force: true });
  }

  /** Absolute path of a served file, or null when the folder/name is not one of ours. */
  pathOf(folder: string, file: string): string | null {
    const name = file.endsWith('.png') ? file.slice(0, -4) : '';
    if (!(LOCAL_SNAPSHOT_FOLDERS as readonly string[]).includes(folder)) return null;
    if (!SNAPSHOT_NAME.test(name)) return null;
    return join(this.dir, folder, `${name}.png`);
  }

  private stored(folder: LocalSnapshotFolder, name: string): StoredSnapshot {
    return {
      key: `${folder}/${name}.png`,
      url: `${this.publicBaseUrl}/snapshots/${folder}/${name}.png`,
    };
  }

  private parse(key: string): { folder: LocalSnapshotFolder; name: string } {
    const match = /^(pending|orders)\/([a-f\d]{24}-[a-f\d]{16})\.png$/.exec(key);
    if (!match) throw new Error(`Invalid snapshot key ${key}`);
    return { folder: match[1] as LocalSnapshotFolder, name: match[2]! };
  }
}
