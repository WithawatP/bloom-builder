'use client';

import {
  type AdminPreset,
  type Locale,
  objectIdSchema,
  PRESET_NAME_MAX,
  presetNameSchema,
} from '@bloom-builder/shared';
import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { Menu } from '@/components/ui/Menu';
import { Link } from '@/i18n/navigation';
import { useErrorText } from '@/lib/errors';
import { formatDateTime } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminPresets, useDeleteAdminPreset, useRenameAdminPreset } from '@/lib/queries/admin';
import { adminCustomerPath } from '@/lib/routes';
import {
  AdminPageHeader,
  DataTable,
  LoadError,
  Pagination,
  SearchBox,
  Swatch,
  TableSkeleton,
  Td,
  Th,
} from '../ui';
import { useUrlState } from '../use-url-state';
import { PresetBadges } from '@/components/builder/presets/PresetBadges';
import { useLingering } from '@/lib/motion/use-lingering';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

function RenameModal({
  preset,
  onClose,
  open = true,
}: {
  preset: AdminPreset;
  onClose: () => void;
  open?: boolean;
}) {
  const t = useTranslations('Admin.presets');
  const toast = useToast();
  const errorText = useErrorText();
  const rename = useRenameAdminPreset();
  const [name, setName] = useState(preset.name);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!presetNameSchema.safeParse(name).success) {
      setError(t('nameInvalid', { max: PRESET_NAME_MAX }));
      return;
    }
    try {
      await rename.mutateAsync({ id: preset.id, name: name.trim() });
      toast(t('renamed'));
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('renameTitle')}
      description={t('renameBody', { owner: preset.owner.name })}
      size="sm"
      dismissible={!rename.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={rename.isPending}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="rename-preset" loading={rename.isPending}>
            {t('save')}
          </Button>
        </>
      }
    >
      <form id="rename-preset" noValidate onSubmit={submit}>
        <Field label={t('name')} error={error ?? undefined} required>
          {(f) => (
            <Input
              {...f}
              value={name}
              maxLength={PRESET_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

/**
 * /admin/presets (docs/SPEC.md §8): every customer's presets with the status and today's price the
 * customer sees; filter by customer (`?customerId=`, from the customer page) or search; rename or
 * delete (asks first).
 */
export function PresetsList() {
  const t = useTranslations('Admin.presets');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const errorText = useErrorText();
  const [params, set] = useUrlState();
  const page = Number(params.page);
  const customerId = objectIdSchema.safeParse(params.customerId).success
    ? params.customerId
    : undefined;
  const query = {
    customerId,
    q: params.q || undefined,
    page: Number.isInteger(page) && page > 1 ? page : undefined,
  };
  const { data, error, refetch, isPending } = useAdminPresets(query);
  const remove = useDeleteAdminPreset();
  const [renaming, setRenaming] = useState<AdminPreset | null>(null);
  const renameShown = useLingering(renaming);
  const [deleting, setDeleting] = useState<AdminPreset | null>(null);
  const owner = customerId ? data?.items[0]?.owner : undefined;

  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <SearchBox
          value={query.q ?? ''}
          onSearch={(q) => set({ q })}
          label={t('search')}
          placeholder={t('searchPlaceholder')}
          className="md:w-96"
        />
        {customerId && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => set({ customerId: '' })}
            icon={<X aria-hidden strokeWidth={2} className="size-4" />}
          >
            {t('customerFilter', { name: owner?.name ?? '…' })}
          </Button>
        )}
      </div>

      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : isPending || !data ? (
        <TableSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <>
          {/* Narrow (portrait iPad): no colours or date, actions in a ⋯ menu. */}
          <DataTable label={t('title')}>
            <thead>
              <tr>
                <Th>{t('name')}</Th>
                <Th>{t('owner')}</Th>
                <Th className="@max-3xl:hidden">{t('bouquet')}</Th>
                <Th>{t('statusCol')}</Th>
                <Th className="text-right">{t('priceToday')}</Th>
                <Th className="@max-4xl:hidden">{t('updated')}</Th>
                <Th>
                  <span className="sr-only">{t('actions')}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <Td className="font-medium">{p.name}</Td>
                  <Td>
                    <Link
                      href={adminCustomerPath(p.owner.id)}
                      className="flex max-w-52 flex-col hover:underline"
                    >
                      <span className="truncate">{p.owner.name}</span>
                      <span className="truncate text-xs text-muted @max-4xl:hidden">
                        {p.owner.email}
                      </span>
                    </Link>
                  </Td>
                  <Td className="@max-3xl:hidden">
                    <div
                      className="flex items-center gap-1"
                      aria-label={t('bouquetLabel', {
                        stems: p.stemDetails.map((s) => s.name?.[locale] ?? '—').join(', '),
                        paper: p.paper.name?.[locale] ?? '—',
                        ribbon: p.ribbon.name?.[locale] ?? '—',
                      })}
                      role="img"
                    >
                      {[...p.stemDetails]
                        .sort((a, b) => a.slot - b.slot)
                        .map((s) => (
                          <Swatch key={s.slot} color={s.colorHex} />
                        ))}
                      <span className="mx-1 h-4 w-px bg-line" aria-hidden />
                      <Swatch color={p.paper.colorHex} className="rounded-[4px]" />
                      <Swatch color={p.ribbon.colorHex} className="h-2 w-4 rounded-full" />
                    </div>
                  </Td>
                  <Td>
                    <PresetBadges availability={p.availability} />
                  </Td>
                  <Td className="text-right tabular-nums">
                    {p.availability.priceSatang === null
                      ? '—'
                      : formatBaht(p.availability.priceSatang)}
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-muted @max-4xl:hidden">
                    {formatDateTime(p.updatedAt, locale)}
                  </Td>
                  <Td>
                    <Menu
                      label={t('actionsFor', { name: p.name })}
                      className="flex justify-end @4xl:hidden"
                      items={[
                        { key: 'rename', label: t('rename'), onSelect: () => setRenaming(p) },
                        {
                          key: 'delete',
                          label: t('delete'),
                          tone: 'danger',
                          onSelect: () => setDeleting(p),
                        },
                      ]}
                    />
                    <div className="flex justify-end gap-1 @max-4xl:hidden">
                      <Button variant="ghost" size="sm" onClick={() => setRenaming(p)}>
                        {t('rename')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="not-disabled:hover:text-danger"
                        onClick={() => setDeleting(p)}
                      >
                        {t('delete')}
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPage={(n) => set({ page: n })}
          />
        </>
      )}

      {renameShown && (
        <RenameModal
          open={renaming !== null}
          preset={renameShown}
          onClose={() => setRenaming(null)}
        />
      )}
      <ConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('deleteTitle', { name: deleting?.name ?? '' })}
        description={deleting ? t('deleteBody', { owner: deleting.owner.name }) : undefined}
        confirmLabel={t('delete')}
        pending={remove.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove.mutateAsync(deleting.id);
            setDeleting(null);
            toast(t('deleted'));
          } catch (err) {
            toast(errorText(err));
          }
        }}
      />
    </>
  );
}
