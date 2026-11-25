'use client';

import {
  type CreateFlowerRequest,
  ErrorCode,
  type Flower,
  flowerSlugSchema,
  modelKeySchema,
} from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { AVAILABLE_MODELS } from '@/components/builder/scene/models/available-models';
import {
  FLOWER_MODEL_ALIASES,
  resolveFlowerModel,
} from '@/components/builder/scene/models/registry';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Select } from '@/components/ui/Dropdown';
import { Checkbox, Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { isApiRequestError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { bahtFromSatang, satangFromBaht } from '@/lib/money';
import { useCreateFlower, useDeleteFlower, useUpdateFlower } from '@/lib/queries/admin';
import { BahtInput, ConfirmModal } from '../ui';

/** Placeholder shapes the scene can draw without a Blender model (registry.ts variants). */
const PLACEHOLDER_KEYS = ['rose', 'peony', 'daisy', 'lily', 'hydrangea'];

/**
 * modelKeys to choose from: the Blender exports (AVAILABLE_MODELS + their colour aliases), the
 * keys flowers already use, and the procedural placeholder shapes.
 */
export function modelKeyChoices(existing: readonly string[], current?: string): string[] {
  return [
    ...new Set([
      ...AVAILABLE_MODELS,
      ...Object.keys(FLOWER_MODEL_ALIASES),
      ...existing,
      ...PLACEHOLDER_KEYS,
      ...(current ? [current] : []),
    ]),
  ].sort();
}

/** "Red rose" → "red-rose" (the slug is only asked for when the flower is created). */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

type Errors = Partial<
  Record<'nameTh' | 'nameEn' | 'slug' | 'price' | 'color' | 'modelKey', string>
>;

export function FlowerFormModal({
  open,
  onClose,
  flower,
  modelKeysInUse,
}: {
  open: boolean;
  onClose: () => void;
  /** Editing this flower; undefined = new flower. */
  flower?: Flower;
  modelKeysInUse: readonly string[];
}) {
  const t = useTranslations('Admin.flowerForm');
  const toast = useToast();
  const errorText = useErrorText();
  const create = useCreateFlower();
  const update = useUpdateFlower();
  const remove = useDeleteFlower();
  const [nameTh, setNameTh] = useState(flower?.name.th ?? '');
  const [nameEn, setNameEn] = useState(flower?.name.en ?? '');
  const [slug, setSlug] = useState(flower?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(false);
  const [color, setColor] = useState(flower?.colorHex ?? '#e2a49c');
  const [price, setPrice] = useState(flower ? bahtFromSatang(flower.pricePerStemSatang) : '');
  const [modelKey, setModelKey] = useState(flower?.modelKey ?? 'tulip');
  const [isActive, setIsActive] = useState(flower?.isActive ?? true);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pending = create.isPending || update.isPending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Errors = {};
    const satang = satangFromBaht(price);
    if (!nameTh.trim()) next.nameTh = t('required');
    if (!nameEn.trim()) next.nameEn = t('required');
    if (satang === null) next.price = t('priceInvalid');
    if (!/^#[0-9a-f]{6}$/i.test(color)) next.color = t('colorInvalid');
    if (!modelKeySchema.safeParse(modelKey).success) next.modelKey = t('modelKeyInvalid');
    if (!flower && !flowerSlugSchema.safeParse(slug).success) next.slug = t('slugInvalid');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length > 0) return;
    const body: CreateFlowerRequest = {
      slug,
      name: { th: nameTh.trim(), en: nameEn.trim() },
      colorHex: color,
      pricePerStemSatang: satang!,
      modelKey,
      isActive,
    };
    try {
      if (flower) {
        const { slug: _slug, ...patch } = body;
        await update.mutateAsync({ id: flower.id, body: patch });
        toast(t('saved'));
      } else {
        await create.mutateAsync(body);
        toast(t('created'));
      }
      onClose();
    } catch (err) {
      if (isApiRequestError(err, ErrorCode.FLOWER_SLUG_TAKEN)) setErrors({ slug: errorText(err) });
      else setFormError(errorText(err));
    }
  }

  const source = resolveFlowerModel({ modelKey });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={flower ? t('editTitle') : t('newTitle')}
      dismissible={!pending}
      footer={
        <>
          {flower && (
            <Button variant="danger" className="sm:mr-auto" onClick={() => setConfirmDelete(true)}>
              {t('delete')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="flower-form" loading={pending}>
            {flower ? t('save') : t('create')}
          </Button>
        </>
      }
    >
      <form id="flower-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('nameTh')} error={errors.nameTh} required>
            {(f) => <Input {...f} value={nameTh} onChange={(e) => setNameTh(e.target.value)} />}
          </Field>
          <Field label={t('nameEn')} error={errors.nameEn} required>
            {(f) => (
              <Input
                {...f}
                value={nameEn}
                onChange={(e) => {
                  setNameEn(e.target.value);
                  if (!flower && !slugTouched) setSlug(slugify(e.target.value));
                }}
              />
            )}
          </Field>
        </div>
        {!flower && (
          <Field label={t('slug')} hint={t('slugHint')} error={errors.slug} required>
            {(f) => (
              <Input
                {...f}
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
              />
            )}
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('price')} hint={t('priceHint')} error={errors.price} required>
            {(f) => (
              <BahtInput
                {...f}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="35"
              />
            )}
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
        <Field
          label={t('model')}
          hint={source.kind === 'gltf' ? t('modelReal') : t('modelPlaceholder')}
          error={errors.modelKey}
          required
        >
          {(f) => (
            <Select
              {...f}
              value={modelKey}
              onChange={setModelKey}
              options={modelKeyChoices(modelKeysInUse, flower?.modelKey).map((key) => ({
                value: key,
                label:
                  resolveFlowerModel({ modelKey: key }).kind === 'gltf'
                    ? `${key} — ${t('modelRealShort')}`
                    : key,
              }))}
            />
          )}
        </Field>
        <Checkbox
          label={t('active')}
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
        />
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </form>
      {flower && (
        <ConfirmModal
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title={t('deleteTitle', { name: flower.name.th })}
          description={t('deleteBody')}
          confirmLabel={t('delete')}
          pending={remove.isPending}
          onConfirm={async () => {
            try {
              await remove.mutateAsync(flower.id);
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
