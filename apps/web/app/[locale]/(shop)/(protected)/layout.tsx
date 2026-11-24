import { RequireAuth } from '@/components/shop/RequireAuth';

// /checkout and /account/* (orders too) need a signed-in customer. /builder is open to guests (M5.1).
export default function ProtectedLayout({ children }: LayoutProps<'/[locale]'>) {
  return <RequireAuth>{children}</RequireAuth>;
}
