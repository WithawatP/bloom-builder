'use client';

import { User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui/Button';
import { iconButtonClasses } from '@/components/ui/IconButton';
import { Link } from '@/i18n/navigation';
import { routes } from '@/lib/routes';

/** Header account button. */
export function AccountControls() {
  const t = useTranslations('Nav');
  return (
    <>
      <Link
        href={routes.login}
        aria-label={t('login')}
        className={iconButtonClasses({ className: 'md:hidden' })}
      >
        <User aria-hidden strokeWidth={1.8} className="size-5" />
      </Link>
      <Link
        href={routes.login}
        className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'max-md:hidden' })}
      >
        {t('login')}
      </Link>
    </>
  );
}
