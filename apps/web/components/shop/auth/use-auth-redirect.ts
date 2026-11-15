'use client';

import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { postAuthLocale, safeNextPath } from '@/lib/auth/next-path';
import { useSession } from '@/lib/auth/use-session';
import { routes } from '@/lib/routes';

/**
 * On /login and /register: once signed in (just now, or already on arrival), go back to the
 * page that sent the user here (`?next=`), else home — in the language saved in the profile.
 * Returns the validated `next` path.
 */
export function useAuthRedirect(): string | null {
  const next = safeNextPath(useSearchParams().get('next'));
  const { status, user } = useSession();
  const locale = useLocale();
  const router = useRouter();
  const profileLocale = user?.locale;

  useEffect(() => {
    if (status !== 'authenticated') return;
    router.replace(next ?? routes.home, { locale: postAuthLocale(profileLocale, locale) });
  }, [status, next, router, profileLocale, locale]);

  return next;
}
