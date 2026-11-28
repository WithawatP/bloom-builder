'use client';

import {
  type Locale,
  type Option,
  OPTION_TYPES,
  type OptionType,
  seedPalette,
} from '@bloom-builder/shared';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Checkbox, Input } from '@/components/ui/Input';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
import { bahtFromSatang, formatBaht, satangFromBaht } from '@/lib/money';
import {
  useAdminOptions,
  useCreateOption,
  useDeleteOption,
  useReorderOptions,
  useUpdateOption,
} from '@/lib/queries/admin';
import { AdminPageHeader, AdminPanel, BahtInput, LoadError, Swatch, TableSkeleton } from '../ui';
import { useLingering } from '@/lib/motion/use-lingering';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

function OptionFormModal({
  type,
  option,
  nextSortOrder,
  onClose,
  open = true,
}: {
  type: OptionType;
  option?: Option;
  nextSortOrder: number;
  onClose: () => void;
  open?: boolean;
}) {
  const t = useTranslations('Admin.options');
  const toast = useToast();
  const errorText = useErrorText();
  const create = useCreateOption();
  const update = useUpdateOption();
  const remove = useDeleteOption();
  const [nameTh, setNameTh] = useState(option?.name.th ?? '');
  const [nameEn, setNameEn] = useState(option?.name.en ?? '');
  const [color, setColor] = useState(option?.colorHex ?? seedPalette.papers.cream);
  const [price, setPrice] = useState(option ? bahtFromSatang(option.priceSatang) : '0');
  const [isActive, setIsActive] = useState(option?.isActive ?? true);
  const [errors, setErrors] = useState<
    Partial<Record<'nameTh' | 'nameEn' | 'color' | 'price', string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pending = create.isPending || update.isPending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const satang = satangFromBaht(price);
    const next: typeof errors = {};
    if (!nameTh.trim()) next.nameTh = t('required');
    if (!nameEn.trim()) next.nameEn = t('required');
    if (!/^#[0-9a-f]{6}$/i.test(color)) next.color = t('colorInvalid');
    if (satang === null) next.price = t('priceInvalid');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    const body = {
      name: { th: nameTh.trim(), en: nameEn.trim() },
      colorHex: color,
      priceSatang: satang!,
      isActive,
    };
    try {
      if (option) await update.mutateAsync({ id: option.id, body });
      else await create.mutateAsync({ ...body, type, sortOrder: nextSortOrder });
      toast(t('saved'));
      onClose();
    } catch (err) {
      setFormError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={option ? t('editTitle') : t(`newTitle.${type}`)}
      dismissible={!pending}
      footer={
        <>
          {option && (
            <Button variant="danger" className="sm:mr-auto" onClick={() => setConfirmDelete(true)}>
              {t('delete')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="option-form" loading={pending}>
            {t('save')}
          </Button>
        </>
      }
    >
      <form id="option-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('nameTh')} error={errors.nameTh} required>
            {(f) => <Input {...f} value={nameTh} onChange={(e) => setNameTh(e.target.value)} />}
          </Field>
          <Field label={t('nameEn')} error={errors.nameEn} required>
            {(f) => <Input {...f} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('price')} error={errors.price} required>
            {(f) => <BahtInput {...f} value={price} onChange={(e) => setPrice(e.target.value)} />}
          </Field>
          <Field label={t('color')} error={errors.color} required>
            {(f) => (
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label={t('colorPicker')}
                  value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-12 w-14 shrink-0 cursor-pointer rounded-field border border-line bg-cloud p-1"
                />
                <Input
                  {...f}
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="font-mono"
                />
              </div>
            )}
          </Field>
        </div>
        <Checkbox
          label={t('active')}
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
        />
        {!isActive && <p className="-mt-2 text-xs text-muted">{t('offHint')}</p>}
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </form>
      {option && (
        <ConfirmModal
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title={t('deleteTitle', { name: option.name.th })}
          description={t('deleteBody')}
          confirmLabel={t('delete')}
          pending={remove.isPending}
          onConfirm={async () => {
            try {
              await remove.mutateAsync(option.id);
              setConfirmDelete(false);
              toast(t('deleted'));
              onClose();
            } catch (err) {
              toast(errorText(err));
            }
          }}
        />
      )}
    </Modal>
  );
}

function OptionGroup({ type, options }: { type: OptionType; options: Option[] }) {
  const t = useTranslations('Admin.options');
  const locale = useLocale() as Locale;
  const reorder = useReorderOptions();
  const toast = useToast();
  const errorText = useErrorText();
  const [editing, setEditing] = useState<Option | 'new' | null>(null);
  const editShown = useLingering(editing);
  const sorted = [...options].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  function move(index: number, delta: -1 | 1) {
    const ids = sorted.map((o) => o.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved!);
    reorder.mutate({ type, ids }, { onError: (err) => toast(errorText(err)) });
  }

  return (
    <AdminPanel
      title={t(`group.${type}`, { count: options.length })}
      action={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setEditing('new')}
          icon={<Plus aria-hidden strokeWidth={2} className="size-4" />}
        >
          {t(`add.${type}`)}
        </Button>
      }
    >
      <ol className="flex flex-col">
        {sorted.map((o, i) => (
          <li
            key={o.id}
            className="flex min-h-14 items-center gap-3 border-t border-line py-1 first:border-t-0"
          >
            <span className="w-5 text-xs text-muted tabular-nums">{i + 1}</span>
            <Swatch color={o.colorHex} className="size-7" />
            <button
              type="button"
              onClick={() => setEditing(o)}
              className="flex min-w-0 flex-1 flex-col text-left hover:underline"
            >
              <span className="truncate text-sm">{o.name[locale]}</span>
              <span className="truncate text-xs text-muted">
                {o.name[locale === 'th' ? 'en' : 'th']}
              </span>
            </button>
            <span className="text-sm tabular-nums">{formatBaht(o.priceSatang)}</span>
            {o.isActive ? (
              <Chip dot="olive">{t('onSale')}</Chip>
            ) : (
              <Chip dot="muted">{t('offSale')}</Chip>
            )}
            <div className="flex">
              <IconButton
                variant="ghost"
                aria-label={t('moveUp', { name: o.name[locale] })}
                disabled={i === 0 || reorder.isPending}
                onClick={() => move(i, -1)}
                icon={<ArrowUp strokeWidth={1.8} className="size-4" />}
              />
              <IconButton
                variant="ghost"
                aria-label={t('moveDown', { name: o.name[locale] })}
                disabled={i === sorted.length - 1 || reorder.isPending}
                onClick={() => move(i, 1)}
                icon={<ArrowDown strokeWidth={1.8} className="size-4" />}
              />
            </div>
          </li>
        ))}
      </ol>
      {editShown && (
        <OptionFormModal
          open={editing !== null}
          type={type}
          option={editShown === 'new' ? undefined : editShown}
          nextSortOrder={sorted.length}
          onClose={() => setEditing(null)}
        />
      )}
    </AdminPanel>
  );
}

/**
 * /admin/options (docs/SPEC.md §8): papers and ribbons — name th/en, colour, price, on/off, order
 * (up/down buttons: the order the builder lists them in). Switching one off keeps it (presets
 * that use it show "discontinued" and load the default instead, SPEC §0).
 */
export function OptionsManager() {
  const t = useTranslations('Admin.options');
  const errorText = useErrorText();
  const { data, error, refetch } = useAdminOptions();
  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />
      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {OPTION_TYPES.map((type) => (
            <OptionGroup key={type} type={type} options={data.filter((o) => o.type === type)} />
          ))}
        </div>
      )}
    </>
  );
}
