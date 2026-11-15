import type { Locale } from '@bloom-builder/shared';
import { redirect } from '@/i18n/navigation';
import { routes } from '@/lib/routes';

export default async function AccountIndexPage({ params }: PageProps<'/[locale]/account'>) {
  const { locale } = await params;
  redirect({ href: routes.profile, locale: locale as Locale });
}
