'use client';

import { themeMotion } from '@bloom-builder/shared';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type CSSProperties,
  memo,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Actions row, pinned under the scrolling body. */
  footer?: ReactNode;
  /** Max width on tablet/desktop. On phones the modal is always a full-width bottom sheet. */
  size?: 'sm' | 'md';
  /**
   * Keep open on backdrop click / Esc, e.g. while a request is running. A backdrop click counts only
   * when the press and the release both happen on the backdrop: selecting text inside and letting go
   * outside does not close it.
   */
  dismissible?: boolean;
}

/** Taller than this, the bottom of the layout viewport is hidden: an on-screen keyboard is up. */
const KEYBOARD_MIN_PX = 120;

/**
 * Where the dialog goes while an on-screen keyboard is open (iPad, phones; M5.1). The layout
 * viewport keeps its height, so a centred card or a bottom sheet would sit partly behind the
 * keyboard: fit it to the visible part instead — a sheet right above the keyboard, a card at the
 * top — so the field and the footer buttons stay in view. null when no keyboard is up.
 */
function useKeyboardFit(open: boolean): CSSProperties | null {
  const [fit, setFit] = useState<CSSProperties | null>(null);
  useEffect(() => {
    const vv = typeof window === 'undefined' ? undefined : window.visualViewport;
    if (!open || !vv) return;
    const update = () => {
      const hidden = window.innerHeight - vv.height - vv.offsetTop;
      if (hidden < KEYBOARD_MIN_PX) {
        setFit(null);
        return;
      }
      const phone = window.matchMedia('(max-width: 767.98px)').matches;
      setFit(
        phone
          ? { maxHeight: vv.height - 8, marginBottom: hidden }
          : { maxHeight: vv.height - 24, marginTop: vv.offsetTop + 12, marginBottom: 'auto' },
      );
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      setFit(null);
    };
  }, [open]);
  return fit;
}

/** A focused field inside the scrolling body is brought into view once the keyboard has opened. */
function revealFocusedField(event: { target: EventTarget }) {
  const el = event.target;
  if (!(el instanceof HTMLElement) || !el.matches('input, textarea, select')) return;
  window.setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 300);
}

/**
 * While the dialog animates out, what it shows stays as it was: the parent has often cleared the
 * data it came from already (`toDelete → null`), which would blank the text mid-fade.
 */
const Frozen = memo(
  function Frozen({ children }: { children: ReactNode; frozen: boolean }) {
    return <>{children}</>;
  },
  (_, next) => next.frozen,
);

/**
 * Native <dialog> (focus trap, Esc, top layer for free). Phones (<768px): bottom sheet with
 * 32px top corners springing up 280ms. Tablet/desktop: centred card popping in. Both animate out
 * too, with the scrim fading (DESIGN.md §6 / §8, M5.4 polish). With an
 * on-screen keyboard up, it fits the visible part of the screen (useKeyboardFit).
 * Every modal and bottom sheet of the app is this component.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  dismissible = true,
}: ModalProps) {
  const t = useTranslations('Common');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const keyboardFit = useKeyboardFit(open);

  // Opening springs in (globals.css "Pop-ups"); closing plays `data-closing` first and closes the
  // dialog when that animation ends (M5.4 polish) — never a cut. Reopening meanwhile cancels it.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      delete dialog.dataset.closing;
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) return;
    dialog.dataset.closing = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(fallback);
      dialog.removeEventListener('animationend', onEnd);
      delete dialog.dataset.closing;
      dialog.close();
    };
    const onEnd = (event: AnimationEvent) => {
      if (event.target === dialog) finish();
    };
    // No animationend without CSS animations (jsdom, a stalled tab): close anyway.
    const fallback = window.setTimeout(finish, themeMotion.durationMs.exit + 80);
    dialog.addEventListener('animationend', onEnd);
    return () => {
      if (done) return;
      done = true;
      window.clearTimeout(fallback);
      dialog.removeEventListener('animationend', onEnd);
    };
  }, [open]);

  // Presses and releases on the ::backdrop target the dialog element itself (the panel fills the
  // dialog box). A click whose press began inside (a text selection dragged out) or that was
  // released inside is not a backdrop click, even though the browser sends it to the dialog.
  const pressedOnBackdrop = useRef(false);
  const releasedOnBackdrop = useRef(false);

  function onBackdropPointer(event: PointerEvent<HTMLDialogElement>) {
    const onBackdrop = event.target === event.currentTarget;
    if (event.type === 'pointerdown') {
      pressedOnBackdrop.current = onBackdrop;
      releasedOnBackdrop.current = false;
    } else {
      releasedOnBackdrop.current = onBackdrop;
    }
  }

  function onBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    const fromBackdrop = pressedOnBackdrop.current && releasedOnBackdrop.current;
    pressedOnBackdrop.current = false;
    releasedOnBackdrop.current = false;
    if (dismissible && fromBackdrop && event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={ref}
      data-modal=""
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onPointerDown={onBackdropPointer}
      onPointerUp={onBackdropPointer}
      onClick={onBackdropClick}
      onFocus={revealFocusedField}
      style={keyboardFit ?? undefined}
      className={cn(
        'bg-cloud p-0 text-ink shadow-lg backdrop:bg-scrim open:flex',
        // Phone: bottom sheet.
        'max-md:mx-0 max-md:mt-auto max-md:mb-0 max-md:max-h-[calc(100dvh-24px)] max-md:w-full max-md:max-w-full',
        'max-md:rounded-t-sheet',
        // Tablet/desktop: centred card.
        'md:m-auto md:max-h-[calc(100dvh-64px)] md:w-[calc(100%-48px)] md:rounded-sheet',
        size === 'sm' ? 'md:max-w-md' : 'md:max-w-xl',
      )}
    >
      <Frozen frozen={!open}>
        <div className="flex max-h-full w-full flex-col">
          <div className="flex items-start justify-between gap-3 px-5 pt-5 md:px-7 md:pt-6">
            <div className="flex flex-col gap-1 pt-2">
              <h2 id={titleId} className="text-h2-sm font-medium md:text-xl">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="text-sm text-muted">
                  {description}
                </p>
              )}
            </div>
            {dismissible && (
              <IconButton
                variant="ghost"
                aria-label={t('close')}
                icon={<X strokeWidth={2} className="size-5" />}
                onClick={onClose}
              />
            )}
          </div>
          {children && <div className="overflow-y-auto px-5 py-4 md:px-7">{children}</div>}
          {footer && (
            <div className="flex flex-col-reverse gap-3 px-5 pt-2 pb-[max(env(safe-area-inset-bottom),20px)] sm:flex-row sm:justify-end md:px-7 md:pb-6">
              {footer}
            </div>
          )}
          {!footer && <div className="pb-[max(env(safe-area-inset-bottom),16px)]" />}
        </div>
      </Frozen>
    </dialog>
  );
}
