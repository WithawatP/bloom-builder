'use client';

import { useMediaQuery } from '@/lib/use-media-query';
import { DESKTOP_LAYOUT_QUERY, type LayoutMode, TABLET_UP_QUERY } from './layout-mode';

/** The live builder layout (layout-mode.ts). `mobile` during SSR. */
export function useLayoutMode(): LayoutMode {
  const desktop = useMediaQuery(DESKTOP_LAYOUT_QUERY);
  const tabletUp = useMediaQuery(TABLET_UP_QUERY);
  if (desktop) return 'desktop';
  return tabletUp ? 'tablet' : 'mobile';
}
