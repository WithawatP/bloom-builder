'use client';

import { type Address, DELIVERY_PROVINCES } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Select } from '@/components/ui/Dropdown';
import { Checkbox, Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
import { useLingering } from '@/lib/motion/use-lingering';
import {
  applyServerFieldError,
  useFieldErrorText,
  zodFormResolver,
} from '@/lib/form/field-messages';
import {
  type AddressFormOutput,
  addressFormSchema,
  type AddressFormValues,
  toAddressRequest,
} from '@/lib/form/schemas';
import { useCreateAddress, useUpdateAddress } from '@/lib/queries/account';
import { findSubdistrict, getDistricts, getSubdistricts } from '@bloom-builder/shared/thai-address';

const EMPTY: AddressFormValues = {
  label: '',
  recipientName: '',
  recipientPhone: '',
  line1: '',
  province: '',
  district: '',
  subdistrict: '',
  postcode: '',
  note: '',
  isDefault: false,
};

function toFormValues(address: Address): AddressFormValues {
  return {
    label: address.label,
    recipientName: address.recipientName,
    recipientPhone: address.recipientPhone,
    line1: address.line1,
    province: address.province,
    district: address.district,
    subdistrict: address.subdistrict,
    postcode: address.postcode,
    note: address.note ?? '',
  };
}

export interface AddressFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Edit this address; omit to add a new one. */
  address?: Address;
  /** The first address always becomes the default, so the checkbox is hidden. */
  isFirst: boolean;
  /** After a successful save, with the full address list the api returned. */
  onSaved?: (addresses: Address[]) => void;
}

/** Add/edit address. Bottom sheet on phones (Modal), centred card from 768px. */
export function AddressFormModal(props: AddressFormModalProps) {
  // Remount per open/target so the form starts from fresh defaults every time; once closed it
  // stays mounted, with the same address, while it animates out (M5.4 polish).
  const key = useLingering(props.open ? (props.address?.id ?? 'new') : null);
  const address = useLingering(props.open ? props.address : undefined);
  if (!key) return null;
  return <AddressFormDialog key={key} {...props} address={address} />;
}

function AddressFormDialog({ open, onClose, address, isFirst, onSaved }: AddressFormModalProps) {
  const t = useTranslations('Address');
  const tCommon = useTranslations('Common');
  const tProvince = useTranslations('Province');
  const locale = useLocale();
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const formId = useId();
  const createAddress = useCreateAddress();
  const updateAddress = useUpdateAddress();
  const pending = createAddress.isPending || updateAddress.isPending;
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<AddressFormValues, unknown, AddressFormOutput>({
    resolver: zodFormResolver(addressFormSchema),
    defaultValues: address ? toFormValues(address) : EMPTY,
  });

  const [province, district, subdistrict] = useWatch({
    control,
    name: ['province', 'district', 'subdistrict'],
  });
  const districts = getDistricts(province);
  const subdistricts = getSubdistricts(province, district);
  const isBangkok = province === 'bangkok';
  const districtLabel = province ? t(isBangkok ? 'khet' : 'amphoe') : t('district');
  const subdistrictLabel = province ? t(isBangkok ? 'khwaeng' : 'tambon') : t('subdistrict');

  const clear = { shouldDirty: true, shouldValidate: false } as const;
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      let saved: Address[];
      if (address) {
        const { isDefault: _ignored, ...body } = toAddressRequest(values);
        // PATCH skips omitted fields, so a cleared note is sent as "" to actually clear it.
        saved = await updateAddress.mutateAsync({
          id: address.id,
          body: { ...body, note: body.note ?? '' },
        });
      } else {
        saved = await createAddress.mutateAsync(toAddressRequest(values));
      }
      onSaved?.(saved);
      toast(address ? t('updated') : t('added'), { tone: 'success' });
      onClose();
    } catch (error) {
      if (!applyServerFieldError(error, setError)) setFormError(errorText(error));
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!pending}
      title={address ? t('editTitle') : t('addTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {tCommon('save')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormAlert message={formError} />
        <Field label={t('label')} hint={t('labelHint')} error={fieldError(errors.label)} required>
          {(p) => <Input {...p} {...register('label')} />}
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t('recipientName')} error={fieldError(errors.recipientName)} required>
            {(p) => <Input {...p} {...register('recipientName')} autoComplete="name" />}
          </Field>
          <Field label={t('recipientPhone')} error={fieldError(errors.recipientPhone)} required>
            {(p) => (
              <Input
                {...p}
                {...register('recipientPhone')}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0812345678"
              />
            )}
          </Field>
        </div>
        <Field label={t('line1')} hint={t('line1Hint')} error={fieldError(errors.line1)} required>
          {(p) => <Input {...p} {...register('line1')} autoComplete="address-line1" />}
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t('province')} error={fieldError(errors.province)} required>
            {(p) => (
              <Controller
                control={control}
                name="province"
                render={({ field }) => (
                  <Select
                    {...p}
                    ref={field.ref}
                    name={field.name}
                    value={field.value}
                    onBlur={field.onBlur}
                    onChange={(value) => {
                      field.onChange(value);
                      setValue('district', '', clear);
                      setValue('subdistrict', '', clear);
                      setValue('postcode', '', clear);
                    }}
                    placeholder={t('chooseProvince')}
                    options={DELIVERY_PROVINCES.map((code) => ({
                      value: code,
                      label: tProvince(code),
                    }))}
                  />
                )}
              />
            )}
          </Field>
          <Field label={districtLabel} error={fieldError(errors.district)} required>
            {(p) => (
              <Controller
                control={control}
                name="district"
                render={({ field }) => (
                  <Select
                    {...p}
                    ref={field.ref}
                    name={field.name}
                    value={field.value}
                    onBlur={field.onBlur}
                    disabled={!province}
                    onChange={(value) => {
                      field.onChange(value);
                      setValue('subdistrict', '', clear);
                      setValue('postcode', '', clear);
                    }}
                    placeholder={t('choose', { what: districtLabel })}
                    options={[
                      // Keep a stored value that is no longer in the dataset selectable.
                      ...(district && !districts.some((d) => d.name.th === district)
                        ? [{ value: district, label: district }]
                        : []),
                      ...districts.map((d) => ({ value: d.name.th, label: d.name[locale] })),
                    ]}
                  />
                )}
              />
            )}
          </Field>
          <Field label={subdistrictLabel} error={fieldError(errors.subdistrict)} required>
            {(p) => (
              <Controller
                control={control}
                name="subdistrict"
                render={({ field }) => (
                  <Select
                    {...p}
                    ref={field.ref}
                    name={field.name}
                    value={field.value}
                    onBlur={field.onBlur}
                    disabled={!district}
                    onChange={(value) => {
                      field.onChange(value);
                      const match = findSubdistrict(province, district, value);
                      setValue('postcode', match?.postcode ?? '', {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    placeholder={t('choose', { what: subdistrictLabel })}
                    options={[
                      ...(subdistrict && !subdistricts.some((s) => s.name.th === subdistrict)
                        ? [{ value: subdistrict, label: subdistrict }]
                        : []),
                      ...subdistricts.map((s) => ({ value: s.name.th, label: s.name[locale] })),
                    ]}
                  />
                )}
              />
            )}
          </Field>
          <Field label={t('postcode')} hint={t('postcodeHint')} error={fieldError(errors.postcode)}>
            {(p) => (
              <Input
                {...p}
                {...register('postcode')}
                readOnly
                tabIndex={-1}
                inputMode="numeric"
                autoComplete="postal-code"
              />
            )}
          </Field>
        </div>

        <Field
          label={`${t('note')} (${tCommon('optional')})`}
          hint={t('noteHint')}
          error={fieldError(errors.note)}
        >
          {(p) => <Textarea {...p} {...register('note')} rows={2} />}
        </Field>
        {!address && !isFirst && <Checkbox label={t('makeDefault')} {...register('isDefault')} />}
      </form>
    </Modal>
  );
}
