import { createHash } from 'node:crypto';
import { SNAPSHOT_NAME, type SnapshotStorage, type StoredSnapshot } from './snapshot-storage';

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** `cloudinary://<api_key>:<api_secret>@<cloud_name>` (validated by validateEnv). */
export function parseCloudinaryUrl(url: string): CloudinaryCredentials {
  const match = /^cloudinary:\/\/([^:@\s]+):([^@\s]+)@([\w-]+)$/.exec(url);
  if (!match) throw new Error('Invalid CLOUDINARY_URL');
  return {
    apiKey: decodeURIComponent(match[1]!),
    apiSecret: decodeURIComponent(match[2]!),
    cloudName: match[3]!,
  };
}

/**
 * Cloudinary's request signature: the parameters sorted by name as `k=v&k=v`, followed by the API
 * secret, SHA-1 hex. (`file`, `api_key`, `resource_type` are not signed.)
 */
export function cloudinarySignature(
  params: Record<string, string | number>,
  apiSecret: string,
): string {
  const payload = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1')
    .update(payload + apiSecret)
    .digest('hex');
}

const FOLDER = 'bloom-builder';

interface CloudinaryResource {
  public_id: string;
  secure_url: string;
}

/**
 * Snapshots on Cloudinary through its upload REST API (no SDK): pending ones under
 * `bloom-builder/pending/`, paid ones renamed to `bloom-builder/orders/`. Keys are public ids.
 */
export class CloudinarySnapshotStorage implements SnapshotStorage {
  private readonly credentials: CloudinaryCredentials;

  constructor(
    cloudinaryUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.credentials = parseCloudinaryUrl(cloudinaryUrl);
  }

  async savePending(name: string, png: Buffer): Promise<StoredSnapshot> {
    if (!SNAPSHOT_NAME.test(name)) throw new Error(`Invalid snapshot name ${name}`);
    const res = await this.call<CloudinaryResource>(
      'upload',
      { public_id: `${FOLDER}/pending/${name}`, overwrite: 'false' },
      { file: `data:image/png;base64,${png.toString('base64')}` },
    );
    return { key: res.public_id, url: res.secure_url };
  }

  async makePermanent(key: string): Promise<StoredSnapshot> {
    const to = key.replace(`${FOLDER}/pending/`, `${FOLDER}/orders/`);
    if (to === key) {
      throw new Error(`Not a pending snapshot: ${key}`);
    }
    const res = await this.call<CloudinaryResource>('rename', {
      from_public_id: key,
      to_public_id: to,
    });
    return { key: res.public_id, url: res.secure_url };
  }

  async remove(key: string): Promise<void> {
    await this.call('destroy', { public_id: key, invalidate: 'true' });
  }

  private async call<T>(
    action: 'upload' | 'rename' | 'destroy',
    signed: Record<string, string>,
    unsigned: Record<string, string> = {},
  ): Promise<T> {
    const { cloudName, apiKey, apiSecret } = this.credentials;
    const params = { ...signed, timestamp: Math.floor(Date.now() / 1000) };
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...params, ...unsigned })) form.append(k, String(v));
    form.append('api_key', apiKey);
    form.append('signature', cloudinarySignature(params, apiSecret));
    const res = await this.fetchFn(`https://api.cloudinary.com/v1_1/${cloudName}/image/${action}`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      throw new Error(`Cloudinary ${action} failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as T;
  }
}
