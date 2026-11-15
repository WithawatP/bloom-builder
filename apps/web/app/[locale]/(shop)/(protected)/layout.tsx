import { RequireAuth } from '@/components/shop/RequireAuth';

// /builder, /orders and /account/* need a signed-in customer (docs/SPEC.md §0: no guests).
export default function ProtectedLayout({ children }: LayoutProps<'/[locale]'>) {
  return <RequireAuth>{children}</RequireAuth>;
}
