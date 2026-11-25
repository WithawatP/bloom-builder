'use client';

import {
  type CatalogResponse,
  type CheckoutRequest,
  calculateBouquetPrice,
  CARD_MESSAGE_MAX,
  DELIVERY_SLOTS,
  type DeliveryProvince,
  type DeliverySlot,
  deliveryDates,
  ErrorCode,
  type Locale,
  RESERVATION_TTL_MINUTES,
  type SlotIndex,
  sceneColors,
  seedPalette,
  type StockShortage,
  type ValidationIssue,
} from '@bloom-builder/shared';
import { CalendarClock, ChevronRight, CircleAlert, MapPin, Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { AddressFormModal } from '@/components/shop/account/AddressFormModal';
import { type BouquetLine, BouquetLines } from '@/components/shop/orders/BouquetLines';
import { PriceLines } from '@/components/shop/orders/order-ui';
import { StartArrangingLink } from '@/components/shop/StartArrangingLink';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/ui/FormAlert';
import { Select, Textarea } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link, useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { captureBouquetSnapshot } from '@/lib/builder/snapshot';
import { checkoutSession, type CheckoutDraft } from '@/lib/checkout/session';
import { cn } from '@/lib/cn';
import { closedZoneProvince, useErrorText } from '@/lib/errors';
import { formatMediumDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { celebrate } from '@/lib/motion/celebrate';
import { useAddresses } from '@/lib/queries/account';
import { catalogKeys, useCatalog } from '@/lib/queries/catalog';
import { useCheckout } from '@/lib/queries/orders';
import { orderPath, routes } from '@/lib/routes';
import { rehydrateBouquet, useBuilderStore } from '@/stores/builder-store';
import { AddressAddress, AddressPickerModal } from './AddressPicker';
import { DeliveryTimeSheet } from './DeliveryTimeSheet';

type FieldName = 'addressId' | 'deliveryDate' | 'deliverySlot' | 'cardMessage';

/** One line of "what is missing": its text and where tapping it goes. */
interface MissingItem {
  key: 'zone' | 'addressId' | 'deliverySlot';
  /** The field it belongs to (its error shows there too); none for the closed-zone line. */
  field?: FieldName;
  text: string;
  go: () => void;
  /** A button label instead of the chevron ("Change address"). */
  action?: string;
}

/**
 * /checkout (SPEC §5, §8; M4.1 layout): everything important visible without scrolling.
 * Desktop (`lg`): the bouquet and one "deliver to" card (address + date and slot dropdowns) on the
 * left; on the right, sticky, the card message, the price, pay, then what is missing / errors and
 * the reservation note. Phones: the same order in one column, the flower list folded, date and slot
 * in a bottom sheet, and pay in a bar at the bottom. The price is display only — the api recomputes.
 */
export function CheckoutView() {
  const t = useTranslations('Checkout');
  const catalog = useCatalog();
  const [restored, setRestored] = useState(false);
  const [draft, setDraft] = useState<CheckoutDraft | null>(null);

  useEffect(() => {
    void Promise.resolve(rehydrateBouquet()).then(() => {
      setDraft(checkoutSession.draft());
      setRestored(true);
    });
  }, []);

  const stems = useBuilderStore((s) => s.stems);

  if (!restored || catalog.isPending) {
    return (
      <div role="status" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
        <span className="sr-only">{t('loading')}</span>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-56 rounded-card" />
          <Skeleton className="h-56 rounded-card" />
        </div>
        <Skeleton className="h-96 rounded-card max-lg:hidden" />
      </div>
    );
  }
  if (catalog.isError) {
    return <FormAlert message={t('loadError')} />;
  }
  if (stems.length === 0) {
    return (
      <Panel>
        <EmptyState
          message={t('empty')}
          action={
            <StartArrangingLink
              href={routes.builder}
              className={buttonClasses({ variant: 'secondary' })}
            >
              {t('toBuilder')}
            </StartArrangingLink>
          }
        />
      </Panel>
    );
  }
  return <CheckoutForm catalog={catalog.data} draft={draft} />;
}

const PAGE_PROBLEMS_ID = 'checkout-problems';

/** Phones: scrolls to the stock / server error shown in full above the bouquet. */
function showPageProblems() {
  const target = document.getElementById(PAGE_PROBLEMS_ID);
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
}

/** Scrolls to and focuses the visible control of a field (desktop and phone render different ones). */
function focusField(field: FieldName) {
  const target = [...document.querySelectorAll<HTMLElement>(`[data-field="${field}"]`)].find(
    (el) => el.getClientRects().length > 0,
  );
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
}

function CheckoutForm({
  catalog,
  draft,
}: {
  catalog: CatalogResponse;
  draft: CheckoutDraft | null;
}) {
  const t = useTranslations('Checkout');
  const tProvince = useTranslations('Province');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const addresses = useAddresses();
  const checkout = useCheckout();
  const stems = useBuilderStore((s) => s.stems);
  const paperId = useBuilderStore((s) => s.paperId);
  const ribbonId = useBuilderStore((s) => s.ribbonId);

  const dates = useMemo(() => deliveryDates(), []);
  const [pickedAddressId, setAddressId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(dates[0]!);
  const [slot, setSlot] = useState<DeliverySlot | null>(null);
  const [cardMessage, setCardMessage] = useState('');
  /** Set by the first press of Pay: from then on the missing fields are listed and highlighted. */
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [shortage, setShortage] = useState<StockShortage[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const [timeSheet, setTimeSheet] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);
  /** Provinces the api just refused (DELIVERY_ZONE_CLOSED) before the catalog caught up. */
  const [closedNow, setClosedNow] = useState<readonly DeliveryProvince[]>([]);
  const whenErrorId = useId();
  const cardId = useId();
  const cardHintId = useId();

  // Delivery to a province can be paused by the shop (admin, M5.1): the catalog lists open zones.
  const isOpen = (province: DeliveryProvince) =>
    !closedNow.includes(province) && catalog.deliveryZones.some((z) => z.province === province);
  // The default address is preselected until the customer picks one — unless its province is
  // paused: then nothing is picked for them, and the card says why.
  const list = addresses.data ?? [];
  const preferred = list.find((a) => a.isDefault) ?? list[0];
  const preferredOpen = preferred ? isOpen(preferred.province) : false;
  const addressId = pickedAddressId ?? (preferred && preferredOpen ? preferred.id : null);
  const selected = list.find((a) => a.id === addressId) ?? null;
  const closedProvince = selected && !isOpen(selected.province) ? selected.province : null;
  const defaultClosed = !selected && preferred && !preferredOpen ? preferred.province : null;

  const flowers = useMemo(() => new Map(catalog.flowers.map((f) => [f.id, f])), [catalog.flowers]);
  const paper = catalog.papers.find((p) => p.id === paperId);
  const ribbon = catalog.ribbons.find((r) => r.id === ribbonId);
  const feeOf = (province: string) =>
    catalog.deliveryZones.find((z) => z.province === province)?.feeSatang;
  const zoneFee = selected ? feeOf(selected.province) : undefined;
  const missingFlower = stems.some((s) => !flowers.has(s.flowerId));
  const pricing =
    paper && ribbon && !missingFlower
      ? calculateBouquetPrice({
          stemPricesSatang: stems.map((s) => flowers.get(s.flowerId)!.pricePerStemSatang),
          paperPriceSatang: paper.priceSatang,
          ribbonPriceSatang: ribbon.priceSatang,
          deliveryFeeSatang: zoneFee ?? 0,
        })
      : null;
  const deliveryLabel =
    selected && !closedProvince
      ? t('price.delivery', { province: tProvince(selected.province) })
      : null;

  // "Pink rose ×2 · ฿90", then paper and ribbon (the React compiler memoizes this).
  const lines: BouquetLine[] = (() => {
    const counts = new Map<string, number>();
    for (const s of stems) counts.set(s.flowerId, (counts.get(s.flowerId) ?? 0) + 1);
    const out: BouquetLine[] = [...counts].map(([id, count]) => {
      const flower = flowers.get(id);
      return {
        key: id,
        label: `${flower?.name[locale] ?? '—'} ×${count}`,
        colorHex: flower?.colorHex ?? sceneColors.soldOut,
        shape: 'dot',
        priceSatang: flower ? flower.pricePerStemSatang * count : null,
      };
    });
    if (paper) {
      out.push({
        key: `paper-${paper.id}`,
        label: t('bouquet.paper', { name: paper.name[locale] }),
        colorHex: paper.colorHex,
        shape: 'square',
        priceSatang: paper.priceSatang,
      });
    }
    if (ribbon) {
      out.push({
        key: `ribbon-${ribbon.id}`,
        label: t('bouquet.ribbon', { name: ribbon.name[locale] }),
        colorHex: ribbon.colorHex,
        shape: 'square',
        priceSatang: ribbon.priceSatang,
      });
    }
    return out;
  })();

  const closedText = closedProvince
    ? t('address.closed', { province: tProvince(closedProvince) })
    : null;
  // What still has to be done, in page order. A paused province is listed at once (it blocks
  // paying whatever else is filled in); empty fields once Pay has been pressed.
  const missing: MissingItem[] = [];
  if (closedText) {
    missing.push({
      key: 'zone',
      text: closedText,
      go: () => setPicking(true),
      action: t('address.changeAddress'),
    });
  }
  if (attempted && !selected) {
    missing.push({
      key: 'addressId',
      field: 'addressId',
      text: t('missing.address'),
      go: () => focusField('addressId'),
    });
  }
  if (attempted && !slot) {
    missing.push({
      key: 'deliverySlot',
      field: 'deliverySlot',
      text: t('missing.slot'),
      go: () => focusField('deliverySlot'),
    });
  }
  const fieldError = (field: FieldName): string | undefined =>
    serverErrors[field] ?? missing.find((m) => m.field === field)?.text;

  function clearServerError(field: FieldName) {
    setServerErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function pay() {
    setAttempted(true);
    setFormError(null);
    setShortage(null);
    setServerErrors({});
    if (!selected || closedProvince || !slot || !paperId || !ribbonId) return;

    const snapshot =
      draft?.snapshot ??
      (await captureBouquetSnapshot({
        stems: stems.map((s) => ({
          slot: s.slot,
          colorHex: flowers.get(s.flowerId)?.colorHex ?? sceneColors.soldOut,
        })),
        paperHex: paper?.colorHex ?? seedPalette.papers.cream,
      }));
    const body: CheckoutRequest = {
      stems: stems.map((s) => ({ flowerId: s.flowerId, slot: s.slot as SlotIndex })),
      paperId,
      ribbonId,
      addressId: selected.id,
      deliveryDate: date,
      deliverySlot: slot,
      cardMessage: cardMessage.trim() || undefined,
      snapshotImage: snapshot,
      sourcePresetId: draft?.sourcePresetId,
    };
    try {
      const res = await checkout.mutateAsync(body);
      checkoutSession.setPayment({
        orderId: res.orderId,
        provider: res.provider,
        clientSecret: res.clientSecret,
        mockPaymentId: res.mockPaymentId,
      });
      // The api created the order (M5.4): celebrate once for it; the petals keep falling over
      // the payment page. An error never gets here.
      celebrate('ordered', { once: `ordered:${res.orderId}` });
      router.push(orderPath(res.orderId));
    } catch (error) {
      if (isApiRequestError(error, ErrorCode.CHECKOUT_OUT_OF_STOCK)) {
        setShortage((error.details as StockShortage[] | undefined) ?? []);
        return;
      }
      // Paused while this page was open: show it on the address, and refresh the open zones.
      const closed = closedZoneProvince(error);
      if (closed) {
        setClosedNow((provinces) => [...provinces, closed]);
        void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
        return;
      }
      const issues = isApiRequestError(error)
        ? (error.details as ValidationIssue[] | undefined)
        : undefined;
      const fieldIssue = Array.isArray(issues)
        ? issues.find((i) => ['addressId', 'deliveryDate', 'cardMessage'].includes(i.path))
        : undefined;
      if (fieldIssue) setServerErrors({ [fieldIssue.path as FieldName]: errorText(error) });
      else setFormError(errorText(error));
    }
  }

  const payLabel = pricing ? t('payTotal', { total: formatBaht(pricing.totalSatang) }) : t('pay');
  const reserveNote = (
    <p className="text-xs text-muted">{t('reserveNote', { minutes: RESERVATION_TTL_MINUTES })}</p>
  );
  // Under the pay button on desktop (the phone bar has its own one-line summary).
  const problems = (
    <>
      <MissingList items={missing} />
      {shortage && <ShortageAlert shortage={shortage} />}
      {formError && <ErrorLine message={formError} />}
    </>
  );
  // Phone bar: one line that never scrolls (M4.2) — "Missing: delivery time", "2 things missing",
  // or the first line of a stock / server error. Tapping it goes to the first field (or the full
  // message in the page).
  const first = missing[0];
  const barLine: { text: string; go: () => void; action?: string } | null = first
    ? first.key === 'zone'
      ? first
      : {
          text:
            missing.length === 1
              ? t('missing.one', { item: t(`missing.short.${first.key}`) })
              : t('missing.many', { count: missing.length }),
          go: first.go,
        }
    : shortage || formError
      ? { text: shortage ? t('shortage.title') : formError!, go: showPageProblems }
      : null;
  const slotError = fieldError('deliverySlot');
  const dateError = fieldError('deliveryDate');
  const addressError = fieldError('addressId');

  return (
    <>
      <div className="grid gap-4 pb-32 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:pb-0">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Phones: a stock or server error in full (the bar only has room for one line). */}
          {(shortage || formError) && (
            <div id={PAGE_PROBLEMS_ID} tabIndex={-1} className="flex flex-col gap-3 lg:hidden">
              {shortage && <ShortageAlert shortage={shortage} />}
              {formError && <FormAlert message={formError} />}
            </div>
          )}
          {/* ---- The bouquet ---- */}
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
                gets: six kinds of flower, paper, ribbon), the list beside it — the card body is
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

          {/* ---- Deliver to: address + date + slot in one card ---- */}
          <Section
            title={t('address.title')}
            action={
              list.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="-mr-3"
                  aria-label={t('address.changeLabel')}
                  onClick={() => setPicking(true)}
                >
                  {t('address.change')}
                </Button>
              ) : null
            }
          >
            {addresses.isPending ? (
              <Skeleton className="h-20 rounded-field" />
            ) : selected ? (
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
                      {selected.label}
                      {selected.isDefault && (
                        <span className="text-xs font-normal text-muted">
                          {t('address.default')}
                        </span>
                      )}
                    </span>
                    {zoneFee !== undefined && (
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {t('address.fee', { fee: formatBaht(zoneFee) })}
                      </span>
                    )}
                  </p>
                  <AddressAddress address={selected} />
                  {closedText && (
                    <div className="mt-2 flex flex-col gap-2 rounded-field bg-danger/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="flex items-start gap-1.5 text-[13px] text-danger">
                        <CircleAlert
                          aria-hidden
                          strokeWidth={2}
                          className="mt-0.5 size-4 shrink-0"
                        />
                        <span>
                          <span className="font-medium">{closedText}</span>
                          <span className="block text-ink">{t('address.closedHint')}</span>
                        </span>
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        data-field="addressId"
                        className="shrink-0 self-start sm:self-center"
                        onClick={() => setPicking(true)}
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
                  {defaultClosed
                    ? t('address.defaultClosed', { province: tProvince(defaultClosed) })
                    : t('address.none')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {defaultClosed && (
                    <Button
                      variant="secondary"
                      size="sm"
                      data-field="addressId"
                      aria-invalid={addressError ? true : undefined}
                      className={cn(addressError && 'ring-2 ring-danger')}
                      icon={<MapPin strokeWidth={1.8} className="size-4" />}
                      onClick={() => setPicking(true)}
                    >
                      {t('address.pick')}
                    </Button>
                  )}
                  <Button
                    variant={defaultClosed ? 'ghost' : 'secondary'}
                    size="sm"
                    data-field={defaultClosed ? undefined : 'addressId'}
                    aria-invalid={!defaultClosed && addressError ? true : undefined}
                    className={cn(!defaultClosed && addressError && 'ring-2 ring-danger')}
                    icon={<Plus strokeWidth={1.8} className="size-4" />}
                    onClick={() => setAdding(true)}
                  >
                    {t('address.add')}
                  </Button>
                </div>
              </div>
            )}
            {addressError && <FieldError message={addressError} />}

            {/* Desktop: two dropdowns. */}
            <div className="grid grid-cols-2 gap-3 max-lg:hidden">
              <LabelledSelect
                label={t('delivery.date')}
                field="deliveryDate"
                value={date}
                error={dateError}
                onChange={(value) => {
                  setDate(value);
                  clearServerError('deliveryDate');
                }}
              >
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {formatMediumDate(d, locale)}
                  </option>
                ))}
              </LabelledSelect>
              <LabelledSelect
                label={t('delivery.slot')}
                field="deliverySlot"
                value={slot ?? ''}
                error={slotError}
                onChange={(value) => setSlot(value as DeliverySlot)}
              >
                <option value="" disabled>
                  {t('delivery.slotPlaceholder')}
                </option>
                {DELIVERY_SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {formatSlot(s)}
                  </option>
                ))}
              </LabelledSelect>
            </div>

            {/* Phones: one button opening the date + slot sheet. */}
            <div className="flex flex-col gap-2 lg:hidden">
              <button
                type="button"
                data-field="deliverySlot"
                aria-haspopup="dialog"
                aria-describedby={slotError || dateError ? whenErrorId : undefined}
                onClick={() => {
                  setSheetKey((k) => k + 1); // a fresh sheet starts from the current choice
                  setTimeSheet(true);
                }}
                className={cn(
                  'flex min-h-14 w-full items-center gap-3 rounded-field bg-cloud-2 px-4 py-2 text-left pressable active:translate-y-px',
                  (slotError || dateError) && 'ring-2 ring-danger',
                )}
              >
                <CalendarClock
                  aria-hidden
                  strokeWidth={1.8}
                  className="size-5 shrink-0 text-muted"
                />
                {slot ? (
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-xs text-muted">{t('delivery.title')}</span>
                    <span className="truncate text-sm font-medium text-ink tabular-nums">
                      {formatMediumDate(date, locale)} · {formatSlot(slot)}
                    </span>
                  </span>
                ) : (
                  <span className="flex-1 text-sm font-medium text-ink">
                    {t('delivery.choose')}
                  </span>
                )}
                <ChevronRight
                  aria-hidden
                  strokeWidth={1.8}
                  className="size-5 shrink-0 text-muted"
                />
              </button>
              {(slotError || dateError) && (
                <FieldError id={whenErrorId} message={(dateError ?? slotError)!} />
              )}
            </div>
          </Section>
        </div>

        {/* ---- Right (sticky on desktop): card message → price → pay → problems → note ---- */}
        <aside className="lg:sticky lg:top-24">
          <Panel className="flex flex-col gap-4 p-5 md:p-6">
            <div className="flex flex-col gap-2">
              <label htmlFor={cardId} className="text-lg font-medium text-ink">
                {t('card.label')}
              </label>
              <Textarea
                id={cardId}
                value={cardMessage}
                maxLength={CARD_MESSAGE_MAX}
                rows={3}
                aria-describedby={cardHintId}
                aria-invalid={serverErrors.cardMessage ? true : undefined}
                data-field="cardMessage"
                onChange={(e) => {
                  setCardMessage(e.target.value);
                  clearServerError('cardMessage');
                }}
                placeholder={t('card.placeholder')}
                className="min-h-20 resize-none"
              />
              <div className="flex items-start justify-between gap-3 text-xs text-muted">
                <span id={cardHintId}>{t('card.hint')}</span>
                <span className="shrink-0 tabular-nums" aria-live="polite">
                  {t('card.count', { count: cardMessage.length, max: CARD_MESSAGE_MAX })}
                </span>
              </div>
              {serverErrors.cardMessage && <FieldError message={serverErrors.cardMessage} />}
            </div>

            {pricing && (
              <section
                aria-labelledby="price-heading"
                className="flex flex-col gap-3 border-t border-line pt-4"
              >
                <h2 id="price-heading" className="text-lg font-medium text-ink">
                  {t('price.title')}
                </h2>
                <PriceLines pricing={pricing} deliveryLabel={deliveryLabel} />
              </section>
            )}

            <div className="flex flex-col gap-3 max-lg:hidden">
              <Button block loading={checkout.isPending} onClick={() => void pay()}>
                {payLabel}
              </Button>
              {problems}
              {reserveNote}
            </div>
          </Panel>
        </aside>
      </div>

      {/* Phones/tablets: problems, total + pay, note — in a bar at the bottom. */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-cloud-2 px-4 pt-3 pb-[max(10px,env(safe-area-inset-bottom))] shadow-sheet lg:hidden">
        <div className="mx-auto flex max-w-[720px] flex-col gap-2">
          {barLine && (
            <p role="alert" className="flex">
              <button
                type="button"
                onClick={barLine.go}
                className="-mx-2 flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-field px-2 text-left text-sm font-medium text-danger"
              >
                <CircleAlert aria-hidden strokeWidth={2} className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{barLine.text}</span>
                {barLine.action ? (
                  <span className="shrink-0 text-ink underline underline-offset-4">
                    {barLine.action}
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
                {pricing ? formatBaht(pricing.totalSatang) : '—'}
              </span>
            </div>
            <Button
              block
              loading={checkout.isPending}
              onClick={() => void pay()}
              className="flex-1"
            >
              {payLabel}
            </Button>
          </div>
          {reserveNote}
        </div>
      </div>

      <AddressPickerModal
        open={picking}
        addresses={list}
        value={addressId}
        feeOf={(a) => {
          const fee = feeOf(a.province);
          return fee === undefined ? null : formatBaht(fee);
        }}
        isClosed={(a) => !isOpen(a.province)}
        onChange={(id) => {
          setAddressId(id);
          clearServerError('addressId');
          setPicking(false);
        }}
        onAdd={() => {
          setPicking(false);
          setAdding(true);
        }}
        onClose={() => setPicking(false)}
      />
      <AddressFormModal
        open={adding}
        isFirst={list.length === 0}
        onClose={() => setAdding(false)}
        onSaved={(saved) => {
          const known = new Set(list.map((a) => a.id));
          const added = saved.find((a) => !known.has(a.id));
          if (added) {
            setAddressId(added.id);
            clearServerError('addressId');
          }
        }}
      />
      <DeliveryTimeSheet
        key={sheetKey}
        open={timeSheet}
        dates={dates}
        date={date}
        slot={slot}
        onConfirm={(nextDate, nextSlot) => {
          setDate(nextDate);
          setSlot(nextSlot);
          clearServerError('deliveryDate');
          setTimeSheet(false);
        }}
        onClose={() => setTimeSheet(false)}
      />
    </>
  );
}

function Section({
  title,
  action,
  className,
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Panel aria-labelledby={id} className={cn('flex flex-col gap-3 p-5 md:p-6', className)}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-medium text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </Panel>
  );
}

function LabelledSelect({
  label,
  field,
  value,
  error,
  onChange,
  children,
}: {
  label: string;
  field: FieldName;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <Select
        id={id}
        value={value}
        data-field={field}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cn('tabular-nums', error && 'ring-2 ring-danger/40')}
      >
        {children}
      </Select>
      {error && <FieldError id={errorId} message={error} />}
    </div>
  );
}

function FieldError({ message, id }: { message: string; id?: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-[13px] text-danger">
      <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-danger">
      <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

/** What is still missing, each a button that takes you to it (its field, or the address picker). */
function MissingList({ items }: { items: readonly MissingItem[] }) {
  const t = useTranslations('Checkout.missing');
  if (items.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-1">
      <p className="text-sm font-medium text-danger">{t('title')}</p>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              onClick={item.go}
              className="-mx-2 flex min-h-9 w-[calc(100%+16px)] items-center gap-1.5 rounded-field px-2 text-left text-sm text-danger underline-offset-4 hover:underline"
            >
              <CircleAlert aria-hidden strokeWidth={2} className="size-4 shrink-0" />
              <span className="flex-1">{item.text}</span>
              {item.action ? (
                <span className="shrink-0 text-ink underline">{item.action}</span>
              ) : (
                <ChevronRight aria-hidden strokeWidth={2} className="size-4 shrink-0" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShortageAlert({ shortage }: { shortage: StockShortage[] }) {
  const t = useTranslations('Checkout.shortage');
  const locale = useLocale() as Locale;
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-field bg-cloud-2 p-4">
      <p className="flex items-start gap-1.5 text-sm font-medium text-danger">
        <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-4 shrink-0" />
        {t('title')}
      </p>
      <ul className="flex flex-col gap-1 text-sm text-ink">
        {shortage.map((s) => (
          <li key={s.flowerId}>
            {s.available === 0
              ? t('soldOut', { name: s.name[locale], needed: s.needed })
              : t('short', { name: s.name[locale], needed: s.needed, available: s.available })}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t('hint')}</p>
      <Link
        href={routes.builder}
        className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'self-start' })}
      >
        {t('back')}
      </Link>
    </div>
  );
}
