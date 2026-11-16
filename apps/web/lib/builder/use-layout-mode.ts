'use client';

import { useMediaQuery } from '@/lib/use-media-query';
import { DESKTOP_LAYOUT_QUERY, type LayoutMode } from './layout-mode';

/** The live builder layout (layout-mode.ts). `mobile` during SSR. */
export function useLayoutMode(): LayoutMode {
  return useMediaQuery(DESKTOP_LAYOUT_QUERY) ? 'desktop' : 'mobile';
}
