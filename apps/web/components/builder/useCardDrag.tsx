'use client';

// Desktop: drag a flower card from the picker onto the bouquet (M4.3). A click still adds the
// stem as before; a press that moves more than DRAG_THRESHOLD_PX becomes a drag instead:
// - a small copy of the card (the ghost) follows the pointer, the card keeps the pointer capture
//   (so the scene's own hover/drag/orbit stay out of it) and shows the grabbing cursor;
// - the scene says what is under the pointer (builder-ui-store `cardTargetAt`, registered by
//   BouquetStems) and highlights it from `cardDrag`;
// - letting go calls `onDrop` with that target (null = outside the bouquet: cancelled); Esc cancels.
// Mouse and pen only (phones and tablets keep tapping), sold-out cards cannot be dragged.
import type { CatalogFlower } from '@bloom-builder/shared';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { CardDropTarget } from '@/lib/builder/card-drop';
import { cn } from '@/lib/cn';
import { type ScreenPoint, useBuilderUiStore } from '@/stores/builder-ui-store';
import { FlowerThumb } from './FlowerThumb';

/** A press that moves less than this is a click. */
const DRAG_THRESHOLD_PX = 6;

export type CardDropHandler = (
  flower: CatalogFlower,
  target: CardDropTarget | null,
  point: ScreenPoint,
) => void;

interface Ghost {
  flower: CatalogFlower;
  x: number;
  y: number;
  /** Over the bouquet (a drop would do something, or say why not). */
  over: boolean;
}

export function useCardDrag({ enabled, onDrop }: { enabled: boolean; onDrop: CardDropHandler }) {
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const dropRef = useRef(onDrop);
  useEffect(() => {
    dropRef.current = onDrop;
  }, [onDrop]);
  /** A drag just ended on the card: the click the browser sends after it is not an "add". */
  const swallowClick = useRef(false);
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  const start = useCallback(
    (flower: CatalogFlower, event: ReactPointerEvent<HTMLButtonElement>) => {
      swallowClick.current = false;
      if (!enabled || event.button !== 0 || event.pointerType === 'touch') return;
      if (flower.soldOut || flower.sellableStock <= 0) return;
      cleanup.current?.();
      const card = event.currentTarget;
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      let dragging = false;
      const ui = useBuilderUiStore.getState;
      const targetAt = (x: number, y: number) => ui().cardTargetAt?.(x, y) ?? null;

      function move(e: PointerEvent) {
        if (e.pointerId !== pointerId) return;
        if (!dragging) {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD_PX) return;
          dragging = true;
          card.setPointerCapture(pointerId);
          card.style.cursor = 'grabbing';
          document.documentElement.style.userSelect = 'none';
        }
        const target = targetAt(e.clientX, e.clientY);
        ui().setCardDrag({ flowerId: flower.id, target });
        setGhost({ flower, x: e.clientX, y: e.clientY, over: target !== null });
      }
      function finish(e: PointerEvent | null) {
        stop();
        if (!dragging) return;
        swallowClick.current = true;
        const target = e ? targetAt(e.clientX, e.clientY) : null;
        ui().setCardDrag(null);
        setGhost(null);
        if (e) dropRef.current(flower, target, { x: e.clientX, y: e.clientY });
      }
      const up = (e: PointerEvent) => e.pointerId === pointerId && finish(e);
      const cancel = (e: PointerEvent) => e.pointerId === pointerId && finish(null);
      const key = (e: KeyboardEvent) => e.key === 'Escape' && finish(null);
      function stop() {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key);
        if (card.hasPointerCapture(pointerId)) card.releasePointerCapture(pointerId);
        card.style.cursor = '';
        document.documentElement.style.userSelect = '';
        cleanup.current = null;
      }
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key);
      cleanup.current = () => {
        stop();
        ui().setCardDrag(null);
        setGhost(null);
      };
    },
    [enabled],
  );

  /** True (once) when the click that just came is the end of a drag. */
  const consumeClick = useCallback(() => {
    const swallow = swallowClick.current;
    swallowClick.current = false;
    return swallow;
  }, []);

  return { start, consumeClick, ghost: ghost && <CardGhost {...ghost} /> };
}

/**
 * The dragged card, smaller, hanging just below-right of the pointer (DESIGN.md §8): the pointer's
 * tip is where it lands, and the ring or stem under it stays in view.
 */
function CardGhost({ flower, x, y, over }: Ghost) {
  return createPortal(
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-50"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <div
        className={cn(
          'grid size-16 translate-x-2 translate-y-3 -rotate-6 animate-card-lift place-items-center rounded-tile bg-cloud float-md transition-opacity',
          !over && 'opacity-80',
        )}
      >
        <FlowerThumb flower={flower} className="size-11" />
      </div>
    </div>,
    document.body,
  );
}
