'use client';

import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { forgetCurrent, hasInAppHistory, parentPath, recordVisit } from '@/lib/nav/back';
import { iconButtonClasses } from '@/components/ui/IconButton';

/** Records each page of the app in the tab's back stack (lib/nav/back.ts). Mounted once. */
export function NavHistoryTracker() {
  const pathname = usePathname();
  useEffect(() => recordVisit(pathname), [pathname]);
  return null;
}

/**
 * ← in the phone header (M4.1): back through this app's history when there is some, otherwise to
 * the page's parent (replacing the current entry, so ← there does not come back here). `to` always
 * goes to that page (the builder's ← goes home; the bouquet waits in sessionStorage).
 */
export function BackButton({ to, className }: { to?: string; className?: string }) {
  const t = useTranslations('Nav');
  const router = useRouter();
  const pathname = usePathname();

  function onClick() {
    if (to !== undefined) {
      router.push(to);
    } else if (hasInAppHistory()) {
      router.back();
    } else {
      forgetCurrent();
      router.replace(parentPath(pathname));
    }
  }

  return (
    <button
      type="button"
      aria-label={t('back')}
      onClick={onClick}
      className={cn(iconButtonClasses({}), 'shrink-0', className)}
    >
      <ArrowLeft aria-hidden strokeWidth={1.8} className="size-5" />
    </button>
  );
}
