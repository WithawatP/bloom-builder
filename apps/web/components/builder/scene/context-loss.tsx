'use client';

import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

/** How long a lost WebGL context may take to come back before the scene gets a new canvas. */
export const CONTEXT_RESTORE_WAIT_MS = 1500;

/**
 * Inside a <Canvas>. Phones drop WebGL contexts under memory pressure (a page reloaded again and
 * again leaves contexts behind until the old pages are gone). three.js asks the browser to give a
 * lost context back; if it does, the scene just draws again. If it does not within
 * CONTEXT_RESTORE_WAIT_MS, `onLost` runs and the caller mounts a new canvas, instead of leaving a
 * blank one on screen.
 */
export function ContextLossWatcher({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const lostRef = useRef(onLost);
  useEffect(() => {
    lostRef.current = onLost;
  }, [onLost]);

  useEffect(() => {
    const canvas = gl.domElement;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onContextLost = () => {
      timer ??= setTimeout(() => lostRef.current(), CONTEXT_RESTORE_WAIT_MS);
    };
    const onContextRestored = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    return () => {
      if (timer) clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
    };
  }, [gl, invalidate]);
  return null;
}
