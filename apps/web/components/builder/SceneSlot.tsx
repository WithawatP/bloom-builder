'use client';

import type { CatalogResponse } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { Component, type ReactNode, useSyncExternalStore } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { isWebGLAvailable } from './scene/webgl';

/** Placeholder shown while the 3D scene loads (DESIGN.md §6: cloud-2 skeleton, no spinner). */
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

/** Where the 3D bouquet renders: the scene, or an explanation when WebGL is unavailable. */
export function SceneSlot({ catalog }: { catalog: CatalogResponse }) {
  const t = useTranslations('Builder.scene');
  // null on the server / first paint, then the (cached) client check.
  const webgl = useSyncExternalStore<boolean | null>(subscribeNever, getWebGLSupport, () => null);
  if (webgl === null) return <SceneSkeleton />;
  if (!webgl) return <NoWebGL />;
  return (
    <SceneErrorBoundary fallback={<NoWebGL />}>
      <BuilderScene catalog={catalog} label={t('label')} />
    </SceneErrorBoundary>
  );
}
