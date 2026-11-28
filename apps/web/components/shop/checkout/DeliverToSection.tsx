'use client';

import { DELIVERY_SLOTS, type DeliverySlot, type Locale } from '@bloom-builder/shared';
import { CalendarClock, ChevronRight, MapPin, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { formatMediumDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { AddressAddress } from './AddressPicker';
import { ErrorText } from '@/components/ui/ErrorText';
import { Section, LabelledSelect, FieldError } from './checkout-ui';
import { type CheckoutFormState } from './use-checkout-form';

/**
 * "Deliver to": the address (or why none is picked for you), then the date and the slot — two
 * dropdowns on desktop, one button opening the bottom sheet on phones.
 */
export function DeliverToSection({ form: f }: { form: CheckoutFormState }) {
  const t = useTranslations('Checkout');
  const tProvince = useTranslations('Province');
  const locale = useLocale() as Locale;
  return (
    <Section
      title={t('address.title')}
      action={
        f.list.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-3"
            aria-label={t('address.changeLabel')}
            onClick={() => f.setPicking(true)}
          >
            {t('address.change')}
          </Button>
        ) : null
      }
    >
      {f.addresses.isPending ? (
        <Skeleton className="h-20 rounded-field" />
      ) : f.selected ? (
        <div className="flex items-start gap-3">
          <MapPin
            aria-hidden
            strokeWidth={1.8}
            className="mt-0.5 size-5 shrink-0 text-olive-text"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
            {/* The fee shares the label's line, so the address below gets the full width. */}
            <p className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 font-medium text-ink">
                {f.selected.label}
                {f.selected.isDefault && (
                  <span className="text-xs font-normal text-muted">{t('address.default')}</span>
                )}
              </span>
              {f.zoneFee !== undefined && (
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {t('address.fee', { fee: formatBaht(f.zoneFee) })}
                </span>
              )}
            </p>
            <AddressAddress address={f.selected} />
            {f.closedText && (
              <div className="mt-2 flex flex-col gap-2 rounded-field bg-danger/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                <ErrorText>
                  <span>
                    <span className="font-medium">{f.closedText}</span>
                    <span className="block text-ink">{t('address.closedHint')}</span>
                  </span>
                </ErrorText>
                <Button
                  variant="secondary"
                  size="sm"
                  data-field="addressId"
                  className="shrink-0 self-start sm:self-center"
                  onClick={() => f.setPicking(true)}
                >
                  {t('address.changeAddress')}
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">
            {f.defaultClosed
              ? t('address.defaultClosed', { province: tProvince(f.defaultClosed) })
              : t('address.none')}
          </p>
          <div className="flex flex-wrap gap-2">
            {f.defaultClosed && (
              <Button
                variant="secondary"
                size="sm"
                data-field="addressId"
                aria-invalid={f.addressError ? true : undefined}
                className={cn(f.addressError && 'ring-2 ring-danger')}
                icon={<MapPin strokeWidth={1.8} className="size-4" />}
                onClick={() => f.setPicking(true)}
              >
                {t('address.pick')}
              </Button>
            )}
            <Button
              variant={f.defaultClosed ? 'ghost' : 'secondary'}
              size="sm"
              data-field={f.defaultClosed ? undefined : 'addressId'}
              aria-invalid={!f.defaultClosed && f.addressError ? true : undefined}
              className={cn(!f.defaultClosed && f.addressError && 'ring-2 ring-danger')}
              icon={<Plus strokeWidth={1.8} className="size-4" />}
              onClick={() => f.setAdding(true)}
            >
              {t('address.add')}
            </Button>
          </div>
        </div>
      )}
      {f.addressError && <FieldError message={f.addressError} />}

      <div className="grid grid-cols-2 gap-3 max-lg:hidden">
        <LabelledSelect
          label={t('delivery.date')}
          field="deliveryDate"
          value={f.date}
          error={f.dateError}
          onChange={(value) => {
            f.setDate(value);
            f.clearServerError('deliveryDate');
          }}
          options={f.dates.map((d) => ({ value: d, label: formatMediumDate(d, locale) }))}
        />
        <LabelledSelect
          label={t('delivery.slot')}
          field="deliverySlot"
          value={f.slot ?? ''}
          error={f.slotError}
          onChange={(value) => f.setSlot(value as DeliverySlot)}
          placeholder={t('delivery.slotPlaceholder')}
          options={DELIVERY_SLOTS.map((s) => ({ value: s, label: formatSlot(s) }))}
        />
      </div>

      {/* Phones: one button opening the date + slot sheet. */}
      <div className="flex flex-col gap-2 lg:hidden">
        <button
          type="button"
          data-field="deliverySlot"
          aria-haspopup="dialog"
          aria-describedby={f.slotError || f.dateError ? f.whenErrorId : undefined}
          onClick={() => {
            f.setSheetKey((k) => k + 1); // a fresh sheet starts from the current choice
            f.setTimeSheet(true);
          }}
          className={cn(
            'flex min-h-14 w-full items-center gap-3 rounded-field bg-cloud-2 px-4 py-2 text-left pressable active:translate-y-px',
            (f.slotError || f.dateError) && 'ring-2 ring-danger',
          )}
        >
          <CalendarClock aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-muted" />
          {f.slot ? (
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-xs text-muted">{t('delivery.title')}</span>
              <span className="truncate text-sm font-medium text-ink tabular-nums">
                {formatMediumDate(f.date, locale)} · {formatSlot(f.slot)}
              </span>
            </span>
          ) : (
            <span className="flex-1 text-sm font-medium text-ink">{t('delivery.choose')}</span>
          )}
          <ChevronRight aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-muted" />
        </button>
        {(f.slotError || f.dateError) && (
          <FieldError id={f.whenErrorId} message={(f.dateError ?? f.slotError)!} />
        )}
      </div>
    </Section>
  );
}
