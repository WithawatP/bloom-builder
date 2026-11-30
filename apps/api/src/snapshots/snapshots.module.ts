import { Controller, Get, Inject, Module, Param, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { notFound } from '../common/errors';
import type { Env } from '../config/env';
import { BlobSnapshotStorage } from './blob-snapshot.storage';
import { LocalSnapshotStorage } from './local-snapshot.storage';
import { SNAPSHOT_STORAGE, type SnapshotStorage } from './snapshot-storage';

/** Serves locally stored snapshots (development). With Vercel Blob (production), every path is 404. */
@ApiExcludeController()
@Controller('snapshots')
export class SnapshotsController {
  constructor(@Inject(SNAPSHOT_STORAGE) private readonly storage: SnapshotStorage) {}

  @Get(':folder/:file')
  file(@Param('folder') folder: string, @Param('file') file: string, @Res() res: Response): void {
    const path =
      this.storage instanceof LocalSnapshotStorage ? this.storage.pathOf(folder, file) : null;
    if (!path) throw notFound('Snapshot');
    res.type(file.endsWith('.webp') ? 'webp' : 'png');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(path, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  }
}

@Module({
  controllers: [SnapshotsController],
  providers: [
    {
      provide: SNAPSHOT_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): SnapshotStorage => {
        const blobToken = config.get('BLOB_READ_WRITE_TOKEN', { infer: true });
        if (blobToken) return new BlobSnapshotStorage(blobToken);
        // validateEnv already requires the token in production; never fall back to a disk that a
        // serverless function does not keep.
        if (config.get('NODE_ENV', { infer: true }) === 'production') {
          throw new Error('Snapshots need BLOB_READ_WRITE_TOKEN in production');
        }
        return new LocalSnapshotStorage(config.get('SNAPSHOT_DIR', { infer: true }));
      },
    },
  ],
  exports: [SNAPSHOT_STORAGE],
})
export class SnapshotsModule {}
