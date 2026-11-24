'use client';

import { MAX_PRESETS_PER_USER } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Link } from '@/i18n/navigation';
import { routes } from '@/lib/routes';
import { type GuestAction, useBuilderUiStore } from '@/stores/builder-ui-store';

/**
 * Where sign-in sends a guest back to (M5.1): the builder, with the action they pressed, which the
 * builder then carries on (`?resume=`, BuilderView). The bouquet itself waits in sessionStorage.
 */
export function resumePath(action: GuestAction): string {
  return `${routes.builder}?resume=${action}`;
}

/**
 * The guest builder's one door to an account (M5.1): Save, Order and the Preset tab open this
 * bottom sheet (a centred card from `md`) — "sign in or sign up to save / order this bouquet" —
 * instead of doing nothing or bouncing to /login. Both buttons come back to the same bouquet.
 */
export function GuestGate() {
  const t = useTranslations('Builder.guest');
  const action = useBuilderUiStore((s) => s.guestGate);
  const close = useBuilderUiStore((s) => s.closeGuestGate);
  // Keep the last text while the sheet slides away.
  const shown: GuestAction = action ?? 'order';
  const next = resumePath(shown);

  return (
    <Modal
      open={action !== null}
      onClose={close}
      title={t(`title.${shown}`)}
      description={t(`body.${shown}`, { max: MAX_PRESETS_PER_USER })}
      footer={
        <>
          <button
            type="button"
            onClick={close}
            className={buttonClasses({ variant: 'ghost', className: 'whitespace-nowrap' })}
          >
            {t('later')}
          </button>
          <Link
            href={{ pathname: routes.register, query: { next } }}
            onClick={close}
            className={buttonClasses({ variant: 'secondary', className: 'whitespace-nowrap' })}
          >
            {t('register')}
          </Link>
          <Link
            href={{ pathname: routes.login, query: { next } }}
            onClick={close}
            className={buttonClasses({ className: 'whitespace-nowrap' })}
          >
            {t('login')}
          </Link>
        </>
      }
    />
  );
}
