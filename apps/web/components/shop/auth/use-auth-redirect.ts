'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { safeNextPath } from '@/lib/auth/next-path';
import { useSession } from '@/lib/auth/use-session';
import { routes } from '@/lib/routes';

/**
 * On /login and /register: once signed in (just now, or already on arrival), go back to the
 * page that sent the user here (`?next=`), else home. Returns the validated `next` path.
 */
export function useAuthRedirect(): string | null {
  const next = safeNextPath(useSearchParams().get('next'));
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'authenticated') router.replace(next ?? routes.home);
  }, [status, next, router]);

  return next;
}
