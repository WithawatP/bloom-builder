'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { useRouter } from '@/i18n/navigation';
import { logout } from '@/lib/auth/session';
import { routes } from '@/lib/routes';

/** Signs out (this tab and, via BroadcastChannel, the others) and goes home. */
export function useLogout() {
  const t = useTranslations('Auth');
  const toast = useToast();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const run = useCallback(async () => {
    setPending(true);
    try {
      await logout();
      router.replace(routes.home);
      toast(t('loggedOut'));
    } finally {
      setPending(false);
    }
  }, [router, t, toast]);

  return { logout: run, pending };
}
