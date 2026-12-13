import { AdminRouteGuard } from '@/components/admin/AdminRouteGuard';
import { AdminUsersPage } from '@/views/admin/AdminUsersPage';

export default function AdminUsersRoute() {
  return (
    <AdminRouteGuard requireSuperAdmin>
      <AdminUsersPage />
    </AdminRouteGuard>
  );
}
