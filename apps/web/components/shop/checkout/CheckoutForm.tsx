'use client';

import {
  type CatalogResponse,
  CARD_MESSAGE_MAX,
  RESERVATION_TTL_MINUTES,
} from '@bloom-builder/shared';
import { ChevronRight, CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AddressFormModal } from '@/components/shop/account/AddressFormModal';
import { type BouquetLine, BouquetLines } from '@/components/shop/orders/BouquetLines';
import { PriceLines } from '@/components/shop/orders/order-ui';
import { Button, buttonClasses } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/FormAlert';
import { Textarea } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { Link } from '@/i18n/navigation';
import { type CheckoutDraft } from '@/lib/checkout/session';
import { formatBaht } from '@/lib/money';
import { routes } from '@/lib/routes';
import { AddressPickerModal } from './AddressPicker';
import { DeliveryTimeSheet } from './DeliveryTimeSheet';
import {
  PAGE_PROBLEMS_ID,
  Section,
  FieldError,
  ErrorLine,
  MissingList,
  ShortageAlert,
} from './checkout-ui';
import { useCheckoutForm, type CheckoutFormState } from './use-checkout-form';
import { DeliverToSection } from './DeliverToSection';

export function CheckoutForm({
  catalog,
  draft,
}: {
  catalog: CatalogResponse;
  draft: CheckoutDraft | null;
}) {
  const f = useCheckoutForm(catalog, draft);
  return (
    <>
      <div className="grid gap-4 pb-32 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:pb-0">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Phones: a stock or server error in full (the bar only has room for one line). */}
          {(f.shortage || f.formError) && (
            <div id={PAGE_PROBLEMS_ID} tabIndex={-1} className="flex flex-col gap-3 lg:hidden">
              {f.shortage && <ShortageAlert shortage={f.shortage} />}
              {f.formError && <FormAlert message={f.formError} />}
            </div>
          )}
          <BouquetSection draft={draft} lines={f.lines} />
          <DeliverToSection form={f} />
        </div>
        <SummaryAside form={f} />
      </div>
      <PhonePayBar form={f} />
      <CheckoutDialogs form={f} />
    </>
  );
}

function BouquetSection({ draft, lines }: { draft: CheckoutDraft | null; lines: BouquetLine[] }) {
  const t = useTranslations('Checkout');
  return (
    <Section
      title={t('bouquet.title')}
      // 8 rows of BouquetLines: 24px each + 6px gaps.
      className="[--bouquet-rows:calc(8*1.5rem+7*0.375rem)]"
      action={
        <Link
          href={routes.builder}
          className={buttonClasses({ variant: 'ghost', size: 'sm', className: '-mr-3' })}
        >
          {t('bouquet.edit')}
        </Link>
      }
    >
      {/* Desktop: a square picture as tall as eight list rows (the longest a bouquet's list
          gets: six kinds of flower, paper, ribbon), the f.list beside it — the card body is
          exactly the picture's height. */}
      <div className="flex items-start gap-4 lg:gap-6">
        {draft?.snapshot ? (
          // A data URL: next/image adds nothing here.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={draft.snapshot}
            alt={t('bouquet.snapshotAlt')}
            width={800}
            height={800}
            className="aspect-square w-24 shrink-0 rounded-field bg-cloud-2 object-cover sm:w-32 lg:size-(--bouquet-rows) lg:rounded-card"
          />
        ) : null}
        <BouquetLines
          lines={lines}
          fold="mobile"
          className="flex-1 lg:max-h-(--bouquet-rows) lg:overflow-y-auto"
        />
      </div>
    </Section>
  );
}

/** Sticky on desktop: the card message, the price, pay, what is missing, the reservation note. */
function SummaryAside({ form: f }: { form: CheckoutFormState }) {
  const t = useTranslations('Checkout');
  return (
    <aside className="lg:sticky lg:top-24">
      <Panel className="flex flex-col gap-4 p-5 md:p-6">
        <div className="flex flex-col gap-2">
          <label htmlFor={f.cardId} className="text-lg font-medium text-ink">
            {t('card.label')}
          </label>
          <Textarea
            id={f.cardId}
            value={f.cardMessage}
            maxLength={CARD_MESSAGE_MAX}
            rows={3}
            aria-describedby={f.cardHintId}
            aria-invalid={f.serverErrors.cardMessage ? true : undefined}
            data-field="cardMessage"
            onChange={(e) => {
              f.setCardMessage(e.target.value);
              f.clearServerError('cardMessage');
            }}
            placeholder={t('card.placeholder')}
            className="min-h-20 resize-none"
          />
          <div className="flex items-start justify-between gap-3 text-xs text-muted">
            <span id={f.cardHintId}>{t('card.hint')}</span>
            <span className="shrink-0 tabular-nums" aria-live="polite">
              {t('card.count', { count: f.cardMessage.length, max: CARD_MESSAGE_MAX })}
            </span>
          </div>
          {f.serverErrors.cardMessage && <FieldError message={f.serverErrors.cardMessage} />}
        </div>

        {f.pricing && (
          <section
            aria-labelledby="price-heading"
            className="flex flex-col gap-3 border-t border-line pt-4"
          >
            <h2 id="price-heading" className="text-lg font-medium text-ink">
              {t('price.title')}
            </h2>
            <PriceLines pricing={f.pricing} deliveryLabel={f.deliveryLabel} />
          </section>
        )}

        <div className="flex flex-col gap-3 max-lg:hidden">
          <Button block loading={f.checkout.isPending} onClick={() => void f.pay()}>
            {f.payLabel}
          </Button>
          <MissingList items={f.missing} />
          {f.shortage && <ShortageAlert shortage={f.shortage} />}
          {f.formError && <ErrorLine message={f.formError} />}
          <ReserveNote />
        </div>
      </Panel>
    </aside>
  );
}

/** Phones and tablets: one line of what is missing, the total and pay, in a bar at the bottom. */
function PhonePayBar({ form: f }: { form: CheckoutFormState }) {
  const t = useTranslations('Checkout');
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 bg-cloud-2 px-4 pt-3 pb-[max(10px,env(safe-area-inset-bottom))] shadow-sheet lg:hidden">
      <div className="mx-auto flex max-w-[720px] flex-col gap-2">
        {f.barLine && (
          <p role="alert" className="flex">
            <button
              type="button"
              onClick={f.barLine.go}
              className="-mx-2 flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-field px-2 text-left text-sm font-medium text-danger"
            >
              <CircleAlert aria-hidden strokeWidth={2} className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{f.barLine.text}</span>
              {f.barLine.action ? (
                <span className="shrink-0 text-ink underline underline-offset-4">
                  {f.barLine.action}
                </span>
              ) : (
                <ChevronRight aria-hidden strokeWidth={2} className="size-4 shrink-0" />
              )}
            </button>
          </p>
        )}
        <div className="flex items-center gap-3">
          <div className="flex shrink-0 flex-col">
            <span className="text-xs text-muted">{t('price.total')}</span>
            <span className="text-lg font-semibold text-price tabular-nums">
              {f.pricing ? formatBaht(f.pricing.totalSatang) : '—'}
            </span>
          </div>
          <Button
            block
            loading={f.checkout.isPending}
            onClick={() => void f.pay()}
            className="flex-1"
          >
            {f.payLabel}
          </Button>
        </div>
        <ReserveNote />
      </div>
    </div>
  );
}

function CheckoutDialogs({ form: f }: { form: CheckoutFormState }) {
  return (
    <>
      <AddressPickerModal
        open={f.picking}
        addresses={f.list}
        value={f.addressId}
        feeOf={(a) => {
          const fee = f.feeOf(a.province);
          return fee === undefined ? null : formatBaht(fee);
        }}
        isClosed={(a) => !f.isOpen(a.province)}
        onChange={(id) => {
          f.setAddressId(id);
          f.clearServerError('addressId');
          f.setPicking(false);
        }}
        onAdd={() => {
          f.setPicking(false);
          f.setAdding(true);
        }}
        onClose={() => f.setPicking(false)}
      />
      <AddressFormModal
        open={f.adding}
        isFirst={f.list.length === 0}
        onClose={() => f.setAdding(false)}
        onSaved={(saved) => {
          const known = new Set(f.list.map((a) => a.id));
          const added = saved.find((a) => !known.has(a.id));
          if (added) {
            f.setAddressId(added.id);
            f.clearServerError('addressId');
          }
        }}
      />
      <DeliveryTimeSheet
        key={f.sheetKey}
        open={f.timeSheet}
        dates={f.dates}
        date={f.date}
        slot={f.slot}
        onConfirm={(nextDate, nextSlot) => {
          f.setDate(nextDate);
          f.setSlot(nextSlot);
          f.clearServerError('deliveryDate');
          f.setTimeSheet(false);
        }}
        onClose={() => f.setTimeSheet(false)}
      />
    </>
  );
}

function ReserveNote() {
  const t = useTranslations('Checkout');
  return (
    <p className="text-xs text-muted">{t('reserveNote', { minutes: RESERVATION_TTL_MINUTES })}</p>
  );
}
