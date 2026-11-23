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
    sort: (ADMIN_CUSTOMER_SORTS as readonly string[]).includes(p.sort ?? '')
      ? (p.sort as AdminCustomerSort)
      : undefined,
    page: Number.isInteger(page) && page > 1 ? page : undefined,
  };
}

/** /admin/customers (docs/SPEC.md §8): search by name, email or phone; orders and spend per customer. */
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
            value={query.disabled ?? ''}
            onChange={(disabled) => set({ disabled })}
            options={[
              { value: '', label: t('allStates') },
              { value: 'false', label: t('active') },
              { value: 'true', label: t('disabled') },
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
          <DataTable label={t('title')} minWidth={820}>
            <thead>
              <tr>
                <Th>{t('name')}</Th>
                <Th>{t('email')}</Th>
                <Th>{t('phone')}</Th>
                <Th className="text-right">{t('orders')}</Th>
                <Th className="text-right">{t('spent')}</Th>
                <Th>{t('joined')}</Th>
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
                      {c.isDisabled && <Chip dot="danger">{t('disabled')}</Chip>}
                    </div>
                  </Td>
                  <Td className="max-w-64 truncate">{c.email}</Td>
                  <Td className="tabular-nums">
                    {c.phone ?? <span className="text-muted">—</span>}
                  </Td>
                  <Td className="text-right tabular-nums">{c.orderCount}</Td>
                  <Td className="text-right tabular-nums">{formatBaht(c.totalSpentSatang)}</Td>
                  <Td className="whitespace-nowrap text-xs text-muted">
                    {formatDateTime(c.createdAt, locale)}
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
