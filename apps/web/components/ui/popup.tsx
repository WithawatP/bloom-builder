'use client';

import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { themeMotion } from '@bloom-builder/shared';

/** Distance between the button and the panel, and the panel and the screen edge (px). */
const GAP = 6;

const EDGE = 8;

/** Typed letters within this many ms form one search ("ka" finds "Kanchanaburi"). */
const TYPEAHEAD_MS = 600;

type PopupState = 'closed' | 'open' | 'closing';

interface Placement {
  top: number;
  left: number;
  width?: number;
  maxHeight: number;
  side: 'bottom' | 'top';
  originX: number;
}

/**
 * Open/close state, placement under (or over) the trigger, outside clicks, following the page
 * when it scrolls, and the closing animation.
 */
export function usePopup({ matchWidth, align }: { matchWidth: boolean; align: 'start' | 'end' }) {
  const [state, setState] = useState<PopupState>('closed');
  const [placement, setPlacement] = useState<Placement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const rect = trigger.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = vw - EDGE * 2;
    const width = matchWidth ? Math.min(Math.max(rect.width, 180), maxWidth) : undefined;
    const panelWidth = Math.min(width ?? panel.offsetWidth, maxWidth);
    let left = align === 'start' ? rect.left : rect.right - panelWidth;
    left = Math.min(Math.max(left, EDGE), vw - EDGE - panelWidth);
    const below = vh - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const natural = panel.scrollHeight;
    const side = below >= Math.min(natural, 240) || below >= above ? 'bottom' : 'top';
    const maxHeight = Math.max(120, side === 'bottom' ? below : above);
    const height = Math.min(natural, maxHeight);
    setPlacement({
      top: side === 'bottom' ? rect.bottom + GAP : rect.top - GAP - height,
      left,
      width,
      maxHeight,
      side,
      originX: Math.min(Math.max(rect.left + rect.width / 2 - left, 0), panelWidth),
    });
  }, [matchWidth, align]);

  const open = useCallback(() => setState('open'), []);
  const close = useCallback((refocus: boolean) => {
    setState((s) => (s === 'open' ? 'closing' : s));
    if (refocus) triggerRef.current?.focus();
  }, []);

  // Placed before the first paint, so it opens in place.
  useLayoutEffect(() => {
    if (state === 'open') place();
  }, [state, place]);

  useEffect(() => {
    if (state !== 'open') return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setState('closing');
    }
    let frame = 0;
    const follow = (event: Event) => {
      // The list scrolling inside itself does not move it.
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [state, place]);

  // Unmount once the closing animation has played (the timer covers a missed animationend).
  useEffect(() => {
    if (state !== 'closing') return;
    const timer = window.setTimeout(() => setState('closed'), themeMotion.durationMs.exit + 60);
    return () => window.clearTimeout(timer);
  }, [state]);

  const onAnimationEnd = (event: { target: EventTarget; currentTarget: EventTarget }) => {
    if (event.target === event.currentTarget) setState((s) => (s === 'closing' ? 'closed' : s));
  };

  const panelStyle: CSSProperties = placement
    ? {
        position: 'fixed',
        top: placement.top,
        left: placement.left,
        width: placement.width,
        maxWidth: `calc(100vw - ${EDGE * 2}px)`,
        maxHeight: placement.maxHeight,
        transformOrigin: `${placement.originX}px ${placement.side === 'bottom' ? '0' : '100%'}`,
        ['--dropdown-from-y' as string]: placement.side === 'bottom' ? '-6px' : '6px',
      }
    : // Measured before the first paint (useLayoutEffect); never seen here. (Transparent, not
      // hidden: a menu may focus its first item in this very render.)
      { position: 'fixed', top: 0, left: 0, opacity: 0 };

  return {
    state,
    isOpen: state === 'open',
    mounted: state !== 'closed',
    open,
    close,
    triggerRef,
    panelRef,
    panelStyle,
    side: placement?.side ?? 'bottom',
    onAnimationEnd,
  };
}

export const panelClasses =
  'z-50 flex flex-col overflow-y-auto overscroll-contain rounded-field bg-cloud p-1.5 text-ink float-lg';

/**
 * The cloud-2 highlight behind the active row; slides (translate) from row to row. Its height
 * follows the row at once (not animated).
 */
export function useHighlight(
  panelRef: RefObject<HTMLDivElement | null>,
  activeId: string | null,
  mounted: boolean,
) {
  const [box, setBox] = useState<{ y: number; h: number } | null>(null);
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => {
    if (!mounted) {
      // A new opening starts fresh (no slide from where it was last time).
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset with the panel
      setBox(null);
      setPlaced(false);
      return;
    }
    const row = activeId ? document.getElementById(activeId) : null;
    // No active row: it stays where it was and fades out.
    if (row) setBox({ y: row.offsetTop, h: row.offsetHeight });
  }, [activeId, panelRef, mounted]);
  // The first time it appears it is put in place; after that it slides.
  useEffect(() => {
    if (!box || placed) return;
    const frame = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(frame);
  }, [box, placed]);
  if (!box) return null;
  return (
    <span
      aria-hidden
      data-placed={placed || undefined}
      className="dropdown-highlight rounded-[12px] bg-cloud-2"
      style={{
        left: 6,
        right: 6,
        height: box.h,
        translate: `0 ${box.y}px`,
        opacity: activeId ? 1 : 0,
      }}
    />
  );
}

/** Index of the next option whose label starts with `query` (wrapping), or -1. */
export function findTyped(
  labels: readonly string[],
  query: string,
  from: number,
  skip: (i: number) => boolean,
) {
  const q = query.toLocaleLowerCase();
  // Repeating one letter cycles through the matches ("b", "b" → the 2nd "B…").
  const single = q.length > 1 && [...q].every((c) => c === q[0]) ? q[0]! : null;
  const needle = single ?? q;
  const start = single || q.length === 1 ? from + 1 : from;
  for (let n = 0; n < labels.length; n++) {
    const i = (start + n) % labels.length;
    if (!skip(i) && labels[i]!.toLocaleLowerCase().startsWith(needle)) return i;
  }
  return -1;
}

export function useTypeahead() {
  const buffer = useRef('');
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (key: string): string => {
    window.clearTimeout(timer.current);
    buffer.current += key;
    timer.current = window.setTimeout(() => {
      buffer.current = '';
    }, TYPEAHEAD_MS);
    return buffer.current;
  };
}

export const isPrintable = (event: KeyboardEvent) =>
  event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
