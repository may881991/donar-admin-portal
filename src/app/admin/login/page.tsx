import { Suspense } from 'react';
import { AdminLoginPage } from '@/views/admin/AdminLoginPage';

export default function AdminLoginRoute() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
          Loading…
        </div>
      }
    >
      <AdminLoginPage />
    </Suspense>
  );
}
