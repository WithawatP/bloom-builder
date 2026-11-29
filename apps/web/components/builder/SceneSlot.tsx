'use client';

import type { CatalogResponse } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { Component, type ReactNode, useCallback, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useTakingLong } from '@/lib/use-taking-long';
import { isWebGLAvailable } from './scene/webgl';

/**
 * Placeholder shown while the 3D scene loads (DESIGN.md §6: cloud-2 skeleton, no spinner). Still
 * there after LOADING_STUCK_MS, it says so and offers to try again (by default: load the page
 * again) rather than pulsing on in silence.
 */
export function SceneSkeleton({
  onRetry,
  stuckAfterMs,
}: {
  onRetry?: () => void;
  /** Default LOADING_STUCK_MS; 0 when it is already known to be stuck. */
  stuckAfterMs?: number;
}) {
  const t = useTranslations('Builder');
  const stuck = useTakingLong(stuckAfterMs);
  return (
    <div
      role="status"
      aria-label={t('scene.loading')}
      className="grid size-full place-items-center"
    >
      <div className="flex flex-col items-center gap-3">
        <span className="h-40 w-28 animate-soft-pulse rounded-[40%_40%_12px_12px] bg-cloud-2" />
        <span className="h-5 w-44 animate-soft-pulse rounded-full bg-cloud-2" />
        {stuck && (
          <div className="mt-2 flex flex-col items-center gap-3 px-6 text-center">
            <p className="max-w-xs text-sm text-muted">{t('stuck')}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={onRetry ?? (() => window.location.reload())}
            >
              {t('retry')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// three.js only runs in the browser and is heavy: split it out and skip SSR (SPEC §6 Performance).
const BuilderScene = dynamic(() => import('./scene/BuilderScene'), {
  ssr: false,
  loading: () => <SceneSkeleton />,
});

function NoWebGL() {
  const t = useTranslations('Builder.scene');
  return (
    // Right padding on phones keeps the text clear of the floating tool buttons.
    <div className="grid size-full place-items-center pr-20 pl-6 md:px-6">
      <EmptyState message={t('noWebgl')} className="py-0" />
    </div>
  );
}

/** A WebGL context that fails to start (or a crash in the scene) falls back to the message. */
class SceneErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

let webglSupport: boolean | undefined;
const subscribeNever = () => () => {};
function getWebGLSupport(): boolean {
  webglSupport ??= isWebGLAvailable();
  return webglSupport;
}

/** A canvas that loses its context more often than this in one visit is not mounted again. */
const MAX_SCENE_REMOUNTS = 3;

/** Where the 3D bouquet renders: the scene, or an explanation when WebGL is unavailable. */
export function SceneSlot({ catalog }: { catalog: CatalogResponse }) {
  const t = useTranslations('Builder.scene');
  // null on the server / first paint, then the (cached) client check.
  const webgl = useSyncExternalStore<boolean | null>(subscribeNever, getWebGLSupport, () => null);
  // A context lost for good: a new canvas (key), a few times at most (context-loss.tsx).
  const [generation, setGeneration] = useState(0);
  const onContextLost = useCallback(() => setGeneration((n) => n + 1), []);
  if (webgl === null) return <SceneSkeleton />;
  if (!webgl) return <NoWebGL />;
  if (generation > MAX_SCENE_REMOUNTS) {
    return <SceneSkeleton stuckAfterMs={0} onRetry={() => setGeneration(0)} />;
  }
  return (
    <SceneErrorBoundary fallback={<NoWebGL />}>
      <BuilderScene
        key={generation}
        catalog={catalog}
        label={t('label')}
        onContextLost={onContextLost}
      />
    </SceneErrorBoundary>
  );
}
