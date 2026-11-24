'use client';

import type { DeliveryZone } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
import { bahtFromSatang, satangFromBaht } from '@/lib/money';
import { useDeliveryZones, useUpdateDeliveryZone } from '@/lib/queries/admin';
import { AdminPageHeader, AdminPanel, BahtInput, LoadError, Switch, TableSkeleton } from '../ui';

function ZoneCard({ zone }: { zone: DeliveryZone }) {
  const t = useTranslations('Admin.delivery');
  const tProvince = useTranslations('Province');
  const toast = useToast();
  const errorText = useErrorText();
  const update = useUpdateDeliveryZone();
  const [fee, setFee] = useState(bahtFromSatang(zone.feeSatang));
  const [error, setError] = useState<string | null>(null);
  const province = tProvince(zone.province);
  const changed = satangFromBaht(fee) !== zone.feeSatang;

  async function save(event: FormEvent) {
    event.preventDefault();
    const satang = satangFromBaht(fee);
    if (satang === null) {
      setError(t('feeInvalid'));
      return;
    }
    setError(null);
    try {
      await update.mutateAsync({ id: zone.id, body: { feeSatang: satang } });
      toast(t('saved', { province }));
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function toggle(isActive: boolean) {
    try {
      await update.mutateAsync({ id: zone.id, body: { isActive } });
      toast(isActive ? t('opened', { province }) : t('closed', { province }));
    } catch (err) {
      toast(errorText(err));
    }
  }

  return (
    <AdminPanel title={province}>
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <Field label={t('fee')} error={error ?? undefined} required>
          {(f) => <BahtInput {...f} value={fee} onChange={(e) => setFee(e.target.value)} />}
        </Field>
        <Switch
          checked={zone.isActive}
          onChange={(v) => void toggle(v)}
          disabled={update.isPending}
          label={zone.isActive ? t('active') : t('inactive')}
        />
        {!zone.isActive && (
          <p className="-mt-2 text-xs text-danger">{t('inactiveHint', { province })}</p>
        )}
        <Button
          type="submit"
          variant="secondary"
          disabled={!changed}
          loading={update.isPending}
          className="self-start"
        >
          {t('save')}
        </Button>
      </form>
    </AdminPanel>
  );
}

/**
 * /admin/delivery (docs/SPEC.md §8): delivery fee per province and whether it is served. A
 * switched-off province disappears from the shop's delivery fees and checkout refuses addresses
 * there (CHECKOUT_ADDRESS_INVALID); saved addresses stay.
 */
export function DeliveryZones() {
  const t = useTranslations('Admin.delivery');
  const errorText = useErrorText();
  const { data, error, refetch } = useDeliveryZones();
  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />
      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton rows={2} />
      ) : (
        <div className="grid max-w-3xl gap-4 md:grid-cols-2">
          {data.map((zone) => (
            <ZoneCard key={`${zone.id}-${zone.feeSatang}`} zone={zone} />
          ))}
        </div>
      )}
    </>
  );
}
