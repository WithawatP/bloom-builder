'use client';

import { LOCALES, type UserProfile } from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { FormAlert } from '@/components/ui/FormAlert';
import { Select } from '@/components/ui/Dropdown';
import { Input } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useErrorText } from '@/lib/errors';
import {
  applyServerFieldError,
  useFieldErrorText,
  zodFormResolver,
} from '@/lib/form/field-messages';
import {
  type ProfileFormOutput,
  profileFormSchema,
  type ProfileFormValues,
} from '@/lib/form/schemas';
import { useMe, useUpdateMe } from '@/lib/queries/account';
import { SectionTitle } from '@/components/ui/Heading';

export function ProfileSection() {
  const t = useTranslations('Profile');
  const me = useMe();
  return (
    <Panel aria-labelledby="profile-heading">
      <SectionTitle id="profile-heading" className="mb-5">
        {t('heading')}
      </SectionTitle>
      {me.data ? (
        // Remount when the saved profile changes so the form shows the new defaults.
        <ProfileForm key={me.data.updatedAt} user={me.data} />
      ) : (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      )}
    </Panel>
  );
}

function ProfileForm({ user }: { user: UserProfile }) {
  const t = useTranslations('Profile');
  const tCommon = useTranslations('Common');
  const tLanguage = useTranslations('Language');
  const fieldError = useFieldErrorText();
  const errorText = useErrorText();
  const toast = useToast();
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const updateMe = useUpdateMe();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues, unknown, ProfileFormOutput>({
    resolver: zodFormResolver(profileFormSchema),
    defaultValues: { name: user.name, phone: user.phone ?? '', locale: user.locale },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const saved = await updateMe.mutateAsync(values);
      toast(tCommon('saved'), { tone: 'success' });
      // The saved language becomes the UI language right away.
      if (saved.locale !== locale) router.replace(pathname, { locale: saved.locale });
    } catch (error) {
      if (!applyServerFieldError(error, setError)) setFormError(errorText(error));
    }
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <FormAlert message={formError} />
      <Field label={t('email')} hint={t('emailHint')}>
        {(props) => <Input {...props} value={user.email} readOnly />}
      </Field>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('name')} error={fieldError(errors.name)} required>
          {(props) => <Input {...props} {...register('name')} autoComplete="name" />}
        </Field>
        <Field label={t('phone')} hint={t('phoneHint')} error={fieldError(errors.phone)}>
          {(props) => (
            <Input
              {...props}
              {...register('phone')}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
            />
          )}
        </Field>
      </div>
      <Field label={t('language')} hint={t('languageHint')} error={fieldError(errors.locale)}>
        {(props) => (
          <Controller
            control={control}
            name="locale"
            render={({ field }) => (
              <Select
                {...props}
                ref={field.ref}
                name={field.name}
                value={field.value}
                onBlur={field.onBlur}
                onChange={field.onChange}
                options={LOCALES.map((option) => ({
                  value: option,
                  label: tLanguage(`name.${option}`),
                }))}
              />
            )}
          />
        )}
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={updateMe.isPending} disabled={!isDirty}>
          {tCommon('save')}
        </Button>
      </div>
    </form>
  );
}
