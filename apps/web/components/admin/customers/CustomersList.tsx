'use client';

import {
  ADMIN_CUSTOMER_SORTS,
  type AdminCustomerListQuery,
  type AdminCustomerSort,
  type Locale,
} from '@bloom-builder/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { Link } from '@/i18n/navigation';
import { useErrorText } from '@/lib/errors';
import { formatDateTime } from '@/lib/format-date';
import { formatBaht } from '@/lib/money';
import { useAdminCustomers } from '@/lib/queries/admin';
import { adminCustomerPath } from '@/lib/routes';
import {
  AdminPageHeader,
  DataTable,
  FilterSelect,
  LoadError,
  Pagination,
  SearchBox,
  TableSkeleton,
  Td,
  Th,
} from '../ui';
import { useUrlState } from '../use-url-state';

function readQuery(p: Record<string, string>): AdminCustomerListQuery {
  const page = Number(p.page);
  return {
    q: p.q || undefined,
    role: p.role === 'customer' || p.role === 'admin' ? p.role : undefined,
    disabled: p.disabled === 'true' || p.disabled === 'false' ? p.disabled : undefined,
    verification: p.verification === 'unverified' ? 'unverified' : undefined,
    sort: (ADMIN_CUSTOMER_SORTS as readonly string[]).includes(p.sort ?? '')
      ? (p.sort as AdminCustomerSort)
      : undefined,
    page: Number.isInteger(page) && page > 1 ? page : undefined,
  };
}

/**
 * /admin/customers (docs/SPEC.md §8): search by name, email or phone; orders and spend per customer.
 * Confirmed accounts only unless the state filter asks for sign-ups awaiting their email link.
 */
export function CustomersList() {
  const t = useTranslations('Admin.customers');
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const [params, set] = useUrlState();
  const query = readQuery(params);
  const { data, error, refetch, isPending } = useAdminCustomers(query);

  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end">
        <SearchBox
          value={query.q ?? ''}
          onSearch={(q) => set({ q })}
          label={t('search')}
          placeholder={t('searchPlaceholder')}
          className="md:w-96"
        />
        <div className="grid grid-cols-3 gap-3 md:flex">
          <FilterSelect
            label={t('role')}
            value={query.role ?? ''}
            onChange={(role) => set({ role })}
            options={[
              { value: '', label: t('allRoles') },
              { value: 'customer', label: t('roles.customer') },
              { value: 'admin', label: t('roles.admin') },
            ]}
          />
          <FilterSelect
            label={t('state')}
            value={query.verification === 'unverified' ? 'unverified' : (query.disabled ?? '')}
            onChange={(state) =>
              set(
                state === 'unverified'
                  ? { verification: state, disabled: '' }
                  : { verification: '', disabled: state },
              )
            }
            options={[
              { value: '', label: t('allStates') },
              { value: 'false', label: t('active') },
              { value: 'true', label: t('disabled') },
              { value: 'unverified', label: t('unverified') },
            ]}
          />
          <FilterSelect
            label={t('sort')}
            value={query.sort ?? 'newest'}
            onChange={(sort) => set({ sort: sort === 'newest' ? '' : sort })}
            options={ADMIN_CUSTOMER_SORTS.map((s) => ({ value: s, label: t(`sorts.${s}`) }))}
          />
        </div>
      </div>

      {error && !data ? (
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      ) : isPending || !data ? (
        <TableSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <>
          {/* Phones (M5.1): readable cards. */}
          <ul className="flex flex-col gap-3 md:hidden" aria-label={t('title')}>
            {data.items.map((c) => (
              <li key={c.id}>
                <Link
                  href={adminCustomerPath(c.id)}
                  className="flex flex-col gap-2 rounded-card bg-cloud p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.name}</span>
                    {c.role === 'admin' && <Chip dot="sky">{t('roles.admin')}</Chip>}
                    {c.isOwner && <Chip dot="salmon">{t('owner')}</Chip>}
                    {c.isDisabled && <Chip dot="danger">{t('disabled')}</Chip>}
                    {!c.emailVerified && <Chip dot="muted">{t('unverified')}</Chip>}
                  </div>
                  <span className="truncate text-sm text-muted">
                    {c.email}
                    {c.phone && <span className="tabular-nums"> · {c.phone}</span>}
                  </span>
                  {c.autoDeleteAt && (
                    <span className="text-xs text-muted">
                      {t('autoDelete', { date: formatDateTime(c.autoDeleteAt, locale) })}
                    </span>
                  )}
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-muted tabular-nums">
                      {t('ordersCount', { count: c.orderCount })}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatBaht(c.totalSpentSatang)}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {/* Narrow (portrait iPad): no phone or sign-up date. */}
          <DataTable label={t('title')} className="hidden md:block">
            <thead>
              <tr>
                <Th>{t('name')}</Th>
                <Th>{t('email')}</Th>
                <Th className="@max-3xl:hidden">{t('phone')}</Th>
                <Th className="text-right">{t('orders')}</Th>
                <Th className="text-right">{t('spent')}</Th>
                <Th className="@max-4xl:hidden">{t('joined')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} className="relative hover:bg-cloud-2/60">
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={adminCustomerPath(c.id)}
                        className="font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {c.name}
                      </Link>
                      {c.role === 'admin' && <Chip dot="sky">{t('roles.admin')}</Chip>}
                      {c.isOwner && <Chip dot="salmon">{t('owner')}</Chip>}
                      {c.isDisabled && <Chip dot="danger">{t('disabled')}</Chip>}
                      {!c.emailVerified && <Chip dot="muted">{t('unverified')}</Chip>}
                    </div>
                  </Td>
                  <Td className="max-w-64 truncate">{c.email}</Td>
                  <Td className="tabular-nums @max-3xl:hidden">
                    {c.phone ?? <span className="text-muted">—</span>}
                  </Td>
                  <Td className="text-right tabular-nums">{c.orderCount}</Td>
                  <Td className="text-right tabular-nums">{formatBaht(c.totalSpentSatang)}</Td>
                  <Td className="whitespace-nowrap text-xs text-muted @max-4xl:hidden">
                    {formatDateTime(c.createdAt, locale)}
                    {c.autoDeleteAt && (
                      <span className="block">
                        {t('autoDelete', { date: formatDateTime(c.autoDeleteAt, locale) })}
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPage={(page) => set({ page })}
          />
        </>
      )}
    </>
  );
}
