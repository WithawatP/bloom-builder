import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SnapshotFormat, SnapshotImage } from './image';
import { SNAPSHOT_NAME, type SnapshotStorage, type StoredSnapshot } from './snapshot-storage';

export const LOCAL_SNAPSHOT_FOLDERS = ['pending', 'orders'] as const;
export type LocalSnapshotFolder = (typeof LOCAL_SNAPSHOT_FOLDERS)[number];

const FILE = /^([a-f\d]{24}-[a-f\d]{16})\.(webp|png)$/;
const KEY = /^(pending|orders)\/([a-f\d]{24}-[a-f\d]{16}\.(?:webp|png))$/;

/**
 * Snapshots on the api's disk (SNAPSHOT_DIR, gitignored), served by SnapshotsController at
 * `/snapshots/<pending|orders>/<name>.<webp|png>`. Development only — production requires Vercel
 * Blob. Keys are `<folder>/<file>`; paying moves the file from pending/ to orders/.
 */
export class LocalSnapshotStorage implements SnapshotStorage {
  constructor(
    private readonly dir: string,
    private readonly publicBaseUrl: string,
  ) {}

  async savePending(
    name: string,
    image: Pick<SnapshotImage, 'bytes' | 'format'>,
  ): Promise<StoredSnapshot> {
    if (!SNAPSHOT_NAME.test(name)) throw new Error(`Invalid snapshot name ${name}`);
    const file = `${name}.${image.format satisfies SnapshotFormat}`;
    await mkdir(join(this.dir, 'pending'), { recursive: true });
    await writeFile(join(this.dir, 'pending', file), image.bytes);
    return this.stored('pending', file);
  }

  async makePermanent(key: string): Promise<StoredSnapshot> {
    const { folder, file } = this.parse(key);
    if (folder === 'orders') return this.stored('orders', file);
    await mkdir(join(this.dir, 'orders'), { recursive: true });
    await rename(join(this.dir, 'pending', file), join(this.dir, 'orders', file));
    return this.stored('orders', file);
  }

  async remove(key: string): Promise<void> {
    const { folder, file } = this.parse(key);
    await rm(join(this.dir, folder, file), { force: true });
  }

  /** Absolute path of a served file, or null when the folder/name is not one of ours. */
  pathOf(folder: string, file: string): string | null {
    if (!(LOCAL_SNAPSHOT_FOLDERS as readonly string[]).includes(folder)) return null;
    if (!FILE.test(file)) return null;
    return join(this.dir, folder, file);
  }

  private stored(folder: LocalSnapshotFolder, file: string): StoredSnapshot {
    return {
      key: `${folder}/${file}`,
      url: `${this.publicBaseUrl}/snapshots/${folder}/${file}`,
    };
  }

  private parse(key: string): { folder: LocalSnapshotFolder; file: string } {
    const match = KEY.exec(key);
    if (!match) throw new Error(`Invalid snapshot key ${key}`);
    return { folder: match[1] as LocalSnapshotFolder, file: match[2]! };
  }
}
