import { AdminShell } from '@/components/admin/AdminShell';

// /admin/* (docs/SPEC.md §8): the back office, its own frame (no shop header). Admins only.
export default function AdminLayout({ children }: LayoutProps<'/[locale]/admin'>) {
  return <AdminShell>{children}</AdminShell>;
}
