import type { Locale } from '@bloom-builder/shared';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { DashboardView } from '@/components/admin/dashboard/DashboardView';
import { pageMetadata } from '@/lib/metadata';

export function generateMetadata({ params }: PageProps<'/[locale]/admin'>) {
  return pageMetadata(params, 'adminDashboard');
}

export default function AdminDashboardPage({ params }: PageProps<'/[locale]/admin'>) {
  setRequestLocale(use(params).locale as Locale);
  return <DashboardView />;
}
