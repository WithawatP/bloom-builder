'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useSession } from '@/lib/auth/use-session';
import { routes } from '@/lib/routes';

/**
 * Client-side guard. The access token lives in memory and the refresh cookie belongs to the
 * api origin, so the web server cannot know who is signed in — the check happens here once the
 * session restore has answered. Not signed in → /login?next=<this page>.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status !== 'anonymous') return;
    const next = `${pathname}${window.location.search}`;
    router.replace({ pathname: routes.login, query: { next } });
  }, [status, pathname, router]);

  if (status !== 'authenticated') return <PageSkeleton />;
  return children;
}

function PageSkeleton() {
  const t = useTranslations('Auth');
  return (
    <div role="status" className="mx-auto w-full max-w-[720px] px-4 pt-4 md:px-6 md:pt-8">
      <span className="sr-only">{t('checkingSession')}</span>
      <Skeleton className="mb-6 h-8 w-48" />
      <Skeleton className="mb-4 h-40 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </div>
  );
}
