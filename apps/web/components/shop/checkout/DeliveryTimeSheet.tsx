'use client';

import {
  DELIVERY_SLOTS,
  type DeliverySlot,
  type IsoDate,
  type Locale,
} from '@bloom-builder/shared';
import { CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { formatShortDate, formatSlot } from '@/lib/format-date';

/**
 * Phones: delivery date and time slot in a bottom sheet (the same Modal as the "open preset"
 * confirmation): the 14 days as a sideways row of chips, the three slots as buttons, then Confirm.
 * Changes apply on Confirm only; closing the sheet keeps the previous choice. Give it a new `key`
 * each time it opens.
 */
export function DeliveryTimeSheet({
  open,
  dates,
  date,
  slot,
  onConfirm,
  onClose,
}: {
  open: boolean;
  dates: readonly IsoDate[];
  date: IsoDate;
  slot: DeliverySlot | null;
  onConfirm: (date: IsoDate, slot: DeliverySlot) => void;
  onClose: () => void;
}) {
  const t = useTranslations('Checkout.delivery');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as Locale;
  const [draftDate, setDraftDate] = useState(date);
  const [draftSlot, setDraftSlot] = useState(slot);
  const [needSlot, setNeedSlot] = useState(false);
  const row = useRef<HTMLDivElement>(null);

  // The parent remounts the sheet (new key) each time it opens, so the drafts above start from the
  // current choice. Bring the chosen day into view.
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      row.current
        ?.querySelector<HTMLElement>('[aria-checked="true"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('title')}
      footer={
        <Button
          block
          onClick={() => {
            if (!draftSlot) {
              setNeedSlot(true);
              return;
            }
            onConfirm(draftDate, draftSlot);
          }}
        >
          {tCommon('confirm')}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <RadioRow label={t('date')}>
          <div
            ref={row}
            className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pt-1 pb-3 md:-mx-7 md:scroll-px-7 md:px-7"
          >
            {dates.map((d) => {
              const { weekday, day } = formatShortDate(d, locale);
              return (
                <SheetRadio
                  key={d}
                  checked={draftDate === d}
                  tabbable={draftDate === d}
                  onSelect={() => setDraftDate(d)}
                  className="w-[4.75rem] shrink-0 snap-start flex-col gap-0 py-2"
                >
                  <span className="text-xs text-muted">{weekday}</span>
                  <span className="text-sm">{day}</span>
                </SheetRadio>
              );
            })}
          </div>
        </RadioRow>
        <RadioRow label={t('slot')}>
          <div className="grid grid-cols-3 gap-2">
            {DELIVERY_SLOTS.map((s, i) => (
              <SheetRadio
                key={s}
                checked={draftSlot === s}
                tabbable={draftSlot === s || (draftSlot === null && i === 0)}
                onSelect={() => {
                  setDraftSlot(s);
                  setNeedSlot(false);
                }}
                className="min-h-12 px-1 text-[13px] tabular-nums min-[400px]:text-sm"
              >
                {formatSlot(s)}
              </SheetRadio>
            ))}
          </div>
          {needSlot && (
            <p role="alert" className="flex items-start gap-1.5 text-[13px] text-danger">
              <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-4 shrink-0" />
              {t('slotRequired')}
            </p>
          )}
        </RadioRow>
      </div>
    </Modal>
  );
}

/** A labelled radio group; ←/→ (and ↑/↓) move between its options like native radios. */
function RadioRow({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const radios = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    const at = radios.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const next = radios[(at + step + radios.length) % radios.length]!;
    next.focus();
    next.click();
  }
  return (
    <div
      role="radiogroup"
      aria-labelledby={id}
      className="flex flex-col gap-2"
      onKeyDown={onKeyDown}
    >
      <span id={id} className="text-sm font-medium text-ink">
        {label}
      </span>
      {children}
    </div>
  );
}

function SheetRadio({
  checked,
  tabbable,
  onSelect,
  className,
  children,
}: {
  checked: boolean;
  /** Roving focus: Tab lands on the chosen option (or the first), arrows move within the group. */
  tabbable: boolean;
  onSelect: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      tabIndex={tabbable ? 0 : -1}
      onClick={onSelect}
      data-raised={checked || undefined}
      className={cn(
        'relative inline-flex min-h-11 items-center justify-center rounded-field bg-cloud-2 px-3 text-sm pressable',
        // The chosen one: a cloud card with the olive ring fades in over the cloud-2 chip.
        'depth [--depth-inset:none] [--depth-rest:none] [--depth-raised-bg:var(--color-cloud)]',
        checked
          ? 'font-medium text-ink [--depth-raised:var(--shadow-md),var(--shadow-lift),inset_0_0_0_2px_var(--color-olive)]'
          : 'text-muted [--depth-raised:none] [--depth-raised-bg:transparent] hover:text-ink active:translate-y-px',
        className,
      )}
    >
      {children}
    </button>
  );
}
