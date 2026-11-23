'use client';

import { type Address, DELIVERY_PROVINCES } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Checkbox, Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useErrorText } from '@/lib/errors';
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
  // Remount per open/target so the form starts from fresh defaults every time.
  if (!props.open) return null;
  return <AddressFormDialog key={props.address?.id ?? 'new'} {...props} />;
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
              <Select
                {...p}
                {...register('province', {
                  onChange: () => {
                    setValue('district', '', clear);
                    setValue('subdistrict', '', clear);
                    setValue('postcode', '', clear);
                  },
                })}
              >
                <option value="" disabled>
                  {t('chooseProvince')}
                </option>
                {DELIVERY_PROVINCES.map((code) => (
                  <option key={code} value={code}>
                    {tProvince(code)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={districtLabel} error={fieldError(errors.district)} required>
            {(p) => (
              <Select
                {...p}
                disabled={!province}
                {...register('district', {
                  onChange: () => {
                    setValue('subdistrict', '', clear);
                    setValue('postcode', '', clear);
                  },
                })}
              >
                <option value="" disabled>
                  {t('choose', { what: districtLabel })}
                </option>
                {/* Keep a stored value that is no longer in the dataset selectable. */}
                {district && !districts.some((d) => d.name.th === district) && (
                  <option value={district}>{district}</option>
                )}
                {districts.map((d) => (
                  <option key={d.name.th} value={d.name.th}>
                    {d.name[locale]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={subdistrictLabel} error={fieldError(errors.subdistrict)} required>
            {(p) => (
              <Select
                {...p}
                disabled={!district}
                {...register('subdistrict', {
                  onChange: (event: { target: { value: string } }) => {
                    const match = findSubdistrict(province, district, event.target.value);
                    setValue('postcode', match?.postcode ?? '', {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  },
                })}
              >
                <option value="" disabled>
                  {t('choose', { what: subdistrictLabel })}
                </option>
                {subdistrict && !subdistricts.some((s) => s.name.th === subdistrict) && (
                  <option value={subdistrict}>{subdistrict}</option>
                )}
                {subdistricts.map((s) => (
                  <option key={s.name.th} value={s.name.th}>
                    {s.name[locale]}
                  </option>
                ))}
              </Select>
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
