import {
  type CatalogResponse,
  type CheckoutRequest,
  calculateBouquetPrice,
  type DeliveryProvince,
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
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { type BouquetLine } from '@/components/shop/orders/BouquetLines';
import { useRouter } from '@/i18n/navigation';
import { isApiRequestError } from '@/lib/api';
import { captureBouquetSnapshot } from '@/lib/builder/snapshot';
import { checkoutSession, type CheckoutDraft } from '@/lib/checkout/session';
import { closedZoneProvince, useErrorText } from '@/lib/errors';
import { formatBaht } from '@/lib/money';
import { celebrate } from '@/lib/motion/celebrate';
import { useAddresses } from '@/lib/queries/account';
import { catalogKeys } from '@/lib/queries/catalog';
import { useCheckout } from '@/lib/queries/orders';
import { orderPath } from '@/lib/routes';
import { useBuilderStore } from '@/stores/builder-store';
import { type FieldName, type MissingItem, showPageProblems, focusField } from './checkout-ui';

export type CheckoutFormState = ReturnType<typeof useCheckoutForm>;

/**
 * The checkout form's state: the address (the default one preselected unless its province is
 * paused), delivery date and slot, card message, what is still missing, and paying.
 */
export function useCheckoutForm(catalog: CatalogResponse, draft: CheckoutDraft | null) {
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

  return {
    list,
    addresses,
    selected,
    zoneFee,
    closedText,
    defaultClosed,
    addressError,
    setPicking,
    setAdding,
    dates,
    date,
    setDate,
    slot,
    setSlot,
    dateError,
    slotError,
    clearServerError,
    whenErrorId,
    setSheetKey,
    setTimeSheet,
    cardId,
    cardHintId,
    cardMessage,
    setCardMessage,
    serverErrors,
    pricing,
    deliveryLabel,
    checkout,
    pay,
    payLabel,
    barLine,
    shortage,
    formError,
    lines,
    picking,
    addressId,
    feeOf,
    isOpen,
    setAddressId,
    adding,
    sheetKey,
    timeSheet,
    missing,
  };
}
