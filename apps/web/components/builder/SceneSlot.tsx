'use client';

import { useTranslations } from 'next-intl';
import type { CatalogResponse } from '@bloom-builder/shared';

export interface SceneSlotProps {
  catalog: CatalogResponse;
}

/** Placeholder shown where the 3D scene renders (and while it loads). */
export function SceneSkeleton() {
  const t = useTranslations('Builder.scene');
  return (
    <div role="status" aria-label={t('loading')} className="grid size-full place-items-center">
      <div className="flex flex-col items-center gap-3">
        <span className="h-40 w-28 animate-soft-pulse rounded-[40%_40%_12px_12px] bg-cloud-2" />
        <span className="h-5 w-44 animate-soft-pulse rounded-full bg-cloud-2" />
      </div>
    </div>
  );
}

/** Where the 3D bouquet scene goes. */
export function SceneSlot(_props: SceneSlotProps) {
  return <SceneSkeleton />;
}
