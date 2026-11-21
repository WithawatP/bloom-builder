'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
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

/**
 * Native <dialog> (focus trap, Esc, top layer for free). Phones (<768px): bottom sheet with
 * 32px top corners sliding up 280ms. Tablet/desktop: centred card. DESIGN.md §6 / §8.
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

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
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
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onPointerDown={onBackdropPointer}
      onPointerUp={onBackdropPointer}
      onClick={onBackdropClick}
      className={cn(
        'bg-cloud p-0 text-ink shadow-lg backdrop:bg-scrim open:flex',
        // Phone: bottom sheet.
        'max-md:mx-0 max-md:mt-auto max-md:mb-0 max-md:max-h-[calc(100dvh-24px)] max-md:w-full max-md:max-w-full',
        'max-md:rounded-t-sheet max-md:open:animate-sheet-in',
        // Tablet/desktop: centred card.
        'md:m-auto md:max-h-[calc(100dvh-64px)] md:w-[calc(100%-48px)] md:rounded-sheet md:open:animate-modal-in',
        size === 'sm' ? 'md:max-w-md' : 'md:max-w-xl',
      )}
    >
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
    </dialog>
  );
}
