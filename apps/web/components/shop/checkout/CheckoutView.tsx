'use client';

import {
  type Address,
  CARD_MESSAGE_MAX,
  type CatalogResponse,
  type CheckoutRequest,
  calculateBouquetPrice,
  DELIVERY_SLOTS,
  type DeliverySlot,
  deliveryDates,
  ErrorCode,
  type Locale,
  type SlotIndex,
  sceneColors,
  seedPalette,
  type StockShortage,
  type ValidationIssue,
} from '@bloom-builder/shared';
import { MapPin, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { AddressFormModal } from '@/components/shop/account/AddressFormModal';
import { PriceLines } from '@/components/shop/orders/order-ui';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Textarea } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Link, useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { captureBouquetSnapshot } from '@/lib/builder/snapshot';
import { checkoutSession, type CheckoutDraft } from '@/lib/checkout/session';
import { cn } from '@/lib/cn';
import { useErrorText } from '@/lib/errors';
import { formatShortDate, formatSlot } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAddresses } from '@/lib/queries/account';
import { useCatalog } from '@/lib/queries/catalog';
import { useCheckout } from '@/lib/queries/orders';
import { orderPath, routes } from '@/lib/routes';
import { rehydrateBouquet, useBuilderStore } from '@/stores/builder-store';

type FieldName = 'addressId' | 'deliveryDate' | 'deliverySlot' | 'cardMessage';

/**
 * /checkout (SPEC §5, §8; DESIGN.md §9): the bouquet with its snapshot, delivery address, date and
 * time slot, card message and the price (display only — the api recomputes it), then pay. One
 * column on phones with the total and pay button in a bar at the bottom; a sticky summary on the
 * right from `lg`.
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
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">{t('loading')}</span>
        <Skeleton className="h-48 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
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
            <Link href={routes.builder} className={buttonClasses({ variant: 'secondary' })}>
              {t('toBuilder')}
            </Link>
          }
        />
      </Panel>
    );
  }
  return <CheckoutForm catalog={catalog.data} draft={draft} />;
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
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [shortage, setShortage] = useState<StockShortage[] | null>(null);
  const [adding, setAdding] = useState(false);

  // The default address is preselected until the customer picks one.
  const list = addresses.data ?? [];
  const addressId = pickedAddressId ?? (list.find((a) => a.isDefault) ?? list[0])?.id ?? null;
  const selected = list.find((a) => a.id === addressId) ?? null;

  const flowers = useMemo(() => new Map(catalog.flowers.map((f) => [f.id, f])), [catalog.flowers]);
  const paper = catalog.papers.find((p) => p.id === paperId);
  const ribbon = catalog.ribbons.find((r) => r.id === ribbonId);
  const zone = selected
    ? catalog.deliveryZones.find((z) => z.province === selected.province)
    : undefined;
  const missingFlower = stems.some((s) => !flowers.has(s.flowerId));
  const pricing =
    paper && ribbon && !missingFlower
      ? calculateBouquetPrice({
          stemPricesSatang: stems.map((s) => flowers.get(s.flowerId)!.pricePerStemSatang),
          paperPriceSatang: paper.priceSatang,
          ribbonPriceSatang: ribbon.priceSatang,
          deliveryFeeSatang: zone?.feeSatang ?? 0,
        })
      : null;
  const deliveryLabel = selected
    ? t('price.delivery', { province: tProvince(selected.province) })
    : null;

  // Grouped lines: "Pink rose ×2 · ฿180".
  const lines = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of stems) counts.set(s.flowerId, (counts.get(s.flowerId) ?? 0) + 1);
    return [...counts].map(([id, count]) => ({ flower: flowers.get(id), count, id }));
  }, [stems, flowers]);

  async function pay() {
    setFormError(null);
    setShortage(null);
    const next: Partial<Record<FieldName, string>> = {};
    if (!selected) next.addressId = t('errors.address');
    if (!slot) next.deliverySlot = t('errors.slot');
    setErrors(next);
    if (Object.keys(next).length > 0 || !paperId || !ribbonId || !selected || !slot) return;

    const snapshot =
      draft?.snapshot ??
      captureBouquetSnapshot({
        stems: stems.map((s) => ({
          slot: s.slot,
          colorHex: flowers.get(s.flowerId)?.colorHex ?? sceneColors.soldOut,
        })),
        paperHex: paper?.colorHex ?? seedPalette.papers.cream,
      });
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
      router.push(orderPath(res.orderId));
    } catch (error) {
      if (isApiRequestError(error, ErrorCode.CHECKOUT_OUT_OF_STOCK)) {
        setShortage((error.details as StockShortage[] | undefined) ?? []);
        return;
      }
      const issues = isApiRequestError(error)
        ? (error.details as ValidationIssue[] | undefined)
        : undefined;
      const fieldIssue = Array.isArray(issues)
        ? issues.find((i) => ['addressId', 'deliveryDate', 'cardMessage'].includes(i.path))
        : undefined;
      if (fieldIssue) setErrors({ [fieldIssue.path as FieldName]: errorText(error) });
      else setFormError(errorText(error));
    }
  }

  const payButton = (className?: string) => (
    <Button block loading={checkout.isPending} onClick={() => void pay()} className={className}>
      {pricing ? t('payTotal', { total: formatBaht(pricing.totalSatang) }) : t('pay')}
    </Button>
  );

  return (
    <div className="grid gap-4 pb-28 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6 lg:pb-0">
      <div className="flex min-w-0 flex-col gap-4">
        {shortage && <ShortageAlert shortage={shortage} />}
        <FormAlert message={formError} />

        <Section
          title={t('bouquet.title')}
          action={
            <Link href={routes.builder} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
              {t('bouquet.edit')}
            </Link>
          }
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {draft?.snapshot ? (
              // A data URL: next/image adds nothing here.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={draft.snapshot}
                alt={t('bouquet.snapshotAlt')}
                width={800}
                height={800}
                className="aspect-square w-full rounded-card bg-cloud-2 object-cover sm:w-44"
              />
            ) : null}
            <ul className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
              {lines.map(({ flower, count, id }) => (
                <li key={id} className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-ink">
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-full"
                      style={{ backgroundColor: flower?.colorHex ?? sceneColors.soldOut }}
                    />
                    <span className="truncate">
                      {flower?.name[locale] ?? '—'} ×{count}
                    </span>
                  </span>
                  <span className="text-muted tabular-nums">
                    {flower ? formatBaht(flower.pricePerStemSatang * count) : '—'}
                  </span>
                </li>
              ))}
              {paper && (
                <OptionLine
                  label={t('bouquet.paper', { name: paper.name[locale] })}
                  hex={paper.colorHex}
                  price={paper.priceSatang}
                />
              )}
              {ribbon && (
                <OptionLine
                  label={t('bouquet.ribbon', { name: ribbon.name[locale] })}
                  hex={ribbon.colorHex}
                  price={ribbon.priceSatang}
                />
              )}
            </ul>
          </div>
        </Section>

        <Section
          title={t('address.title')}
          action={
            list.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus strokeWidth={1.8} className="size-4" />}
                onClick={() => setAdding(true)}
              >
                {t('address.add')}
              </Button>
            ) : null
          }
        >
          {addresses.isPending ? (
            <Skeleton className="h-24 rounded-card" />
          ) : list.length === 0 ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted">{t('address.none')}</p>
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus strokeWidth={1.8} className="size-4" />}
                onClick={() => setAdding(true)}
              >
                {t('address.add')}
              </Button>
            </div>
          ) : (
            <AddressChoices
              addresses={list}
              value={addressId}
              onChange={(id) => {
                setAddressId(id);
                setErrors((e) => ({ ...e, addressId: undefined }));
              }}
              feeFor={(a) => {
                const fee = catalog.deliveryZones.find((z) => z.province === a.province)?.feeSatang;
                return fee === undefined ? null : formatBaht(fee);
              }}
            />
          )}
          {errors.addressId && <FieldError message={errors.addressId} />}
        </Section>

        <Section title={t('delivery.title')}>
          <ChoiceGroup label={t('delivery.date')} error={errors.deliveryDate}>
            <div className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pt-1 pb-5">
              {dates.map((d) => {
                const { weekday, day } = formatShortDate(d, locale);
                return (
                  <RadioChip
                    key={d}
                    checked={date === d}
                    onSelect={() => {
                      setDate(d);
                      setErrors((e) => ({ ...e, deliveryDate: undefined }));
                    }}
                    className="w-[4.75rem] shrink-0 snap-start flex-col gap-0 py-2"
                  >
                    <span className="text-xs text-muted">{weekday}</span>
                    <span className="text-sm">{day}</span>
                  </RadioChip>
                );
              })}
            </div>
          </ChoiceGroup>
          <ChoiceGroup label={t('delivery.slot')} error={errors.deliverySlot}>
            <div className="grid grid-cols-3 gap-2">
              {DELIVERY_SLOTS.map((s) => (
                <RadioChip
                  key={s}
                  checked={slot === s}
                  onSelect={() => {
                    setSlot(s);
                    setErrors((e) => ({ ...e, deliverySlot: undefined }));
                  }}
                  className="tabular-nums"
                >
                  {formatSlot(s)}
                </RadioChip>
              ))}
            </div>
          </ChoiceGroup>
        </Section>

        <Section title={t('card.title')}>
          <Field label={t('card.label')} hint={t('card.hint')} error={errors.cardMessage}>
            {(field) => (
              <div className="flex flex-col gap-1">
                <Textarea
                  {...field}
                  value={cardMessage}
                  maxLength={CARD_MESSAGE_MAX}
                  onChange={(e) => setCardMessage(e.target.value)}
                  placeholder={t('card.placeholder')}
                />
                <p className="self-end text-xs text-muted tabular-nums" aria-live="polite">
                  {t('card.count', { count: cardMessage.length, max: CARD_MESSAGE_MAX })}
                </p>
              </div>
            )}
          </Field>
        </Section>

        {pricing && (
          <Section title={t('price.title')} className="lg:hidden">
            <PriceLines pricing={pricing} deliveryLabel={deliveryLabel} />
          </Section>
        )}
      </div>

      {/* Desktop: sticky summary on the right. */}
      {/* Below the sticky site header (72px). */}
      <aside className="hidden lg:sticky lg:top-24 lg:block">
        <Panel className="flex flex-col gap-4">
          <h2 className="text-lg font-medium text-ink">{t('price.title')}</h2>
          {pricing && <PriceLines pricing={pricing} deliveryLabel={deliveryLabel} />}
          {payButton()}
          <p className="text-xs text-muted">{t('reserveNote')}</p>
        </Panel>
      </aside>

      {/* Phones/tablets: total and pay button in a bar at the bottom. */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-cloud-2 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-sheet lg:hidden">
        <div className="mx-auto flex max-w-[720px] items-center gap-3">
          <div className="flex shrink-0 flex-col">
            <span className="text-xs text-muted">{t('price.total')}</span>
            <span className="text-lg font-semibold text-price tabular-nums">
              {pricing ? formatBaht(pricing.totalSatang) : '—'}
            </span>
          </div>
          {payButton('flex-1')}
        </div>
      </div>

      <AddressFormModal
        open={adding}
        isFirst={list.length === 0}
        onClose={() => setAdding(false)}
        onSaved={(saved) => {
          const known = new Set(list.map((a) => a.id));
          const added = saved.find((a) => !known.has(a.id));
          if (added) {
            setAddressId(added.id);
            setErrors((e) => ({ ...e, addressId: undefined }));
          }
        }}
      />
    </div>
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
    <Panel aria-labelledby={id} className={cn('flex flex-col gap-4', className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-medium text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </Panel>
  );
}

function OptionLine({ label, hex, price }: { label: string; hex: string; price: number }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 text-ink">
        <span aria-hidden className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: hex }} />
        <span className="truncate">{label}</span>
      </span>
      <span className="text-muted tabular-nums">{formatBaht(price)}</span>
    </li>
  );
}

function FieldError({ message }: { message: string }) {
  return (
    <p role="alert" className="text-[13px] text-danger">
      {message}
    </p>
  );
}

/** A labelled radio group of chips. */
function ChoiceGroup({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={id}
      aria-invalid={error ? true : undefined}
      className="flex flex-col gap-2"
    >
      <span id={id} className="text-sm font-medium text-ink">
        {label}
      </span>
      {children}
      {error && <FieldError message={error} />}
    </div>
  );
}

function RadioChip({
  checked,
  onSelect,
  className,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-field px-3 text-sm transition-[translate,box-shadow,color]',
        checked
          ? 'bg-cloud font-medium text-ink float-picked'
          : 'bg-cloud-2 text-muted hover:text-ink active:translate-y-px',
        className,
      )}
    >
      {children}
    </button>
  );
}

function AddressChoices({
  addresses,
  value,
  onChange,
  feeFor,
}: {
  addresses: Address[];
  value: string | null;
  onChange: (id: string) => void;
  feeFor: (address: Address) => string | null;
}) {
  const t = useTranslations('Checkout');
  const tProvince = useTranslations('Province');
  const name = useId();
  return (
    <div role="radiogroup" aria-label={t('address.title')} className="flex flex-col gap-3">
      {addresses.map((a) => {
        const checked = a.id === value;
        const fee = feeFor(a);
        return (
          <label
            key={a.id}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-card p-4 transition-[box-shadow]',
              checked ? 'bg-cloud float-picked' : 'bg-cloud-2 hover:float-sm',
            )}
          >
            <input
              type="radio"
              name={name}
              value={a.id}
              checked={checked}
              onChange={() => onChange(a.id)}
              className="sr-only"
            />
            <MapPin
              aria-hidden
              strokeWidth={1.8}
              className={cn('mt-0.5 size-5 shrink-0', checked ? 'text-olive-text' : 'text-muted')}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
              <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                {a.label}
                {a.isDefault && (
                  <span className="text-xs font-normal text-muted">{t('address.default')}</span>
                )}
              </span>
              <span className="text-ink">
                {a.recipientName} · {a.recipientPhone}
              </span>
              <span className="text-muted">
                {a.line1} {a.subdistrict} {a.district} {tProvince(a.province)} {a.postcode}
              </span>
            </span>
            {fee && (
              <span className="shrink-0 text-xs text-muted tabular-nums">
                {t('address.fee', { fee })}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}

function ShortageAlert({ shortage }: { shortage: StockShortage[] }) {
  const t = useTranslations('Checkout.shortage');
  const locale = useLocale() as Locale;
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card bg-cloud p-5 float-sm">
      <p className="font-medium text-danger">{t('title')}</p>
      <ul className="flex flex-col gap-1 text-sm text-ink">
        {shortage.map((s) => (
          <li key={s.flowerId}>
            {s.available === 0
              ? t('soldOut', { name: s.name[locale], needed: s.needed })
              : t('short', { name: s.name[locale], needed: s.needed, available: s.available })}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">{t('hint')}</p>
      <Link
        href={routes.builder}
        className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'self-start' })}
      >
        {t('back')}
      </Link>
    </div>
  );
}
