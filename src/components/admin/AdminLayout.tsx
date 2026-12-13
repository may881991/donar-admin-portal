'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Compass,
  CreditCard,
  ExternalLink,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { StatusBadge } from '@/components/ui/StatusBadge';

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { adminProfile, isSuperAdmin, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);

  useEffect(() => {
    const q = query(
      collection(db, COLLECTIONS.DONATION_PAYMENTS),
      where('status', '==', 'pending')
    );
    const unsub = onSnapshot(
      q,
      (snap) => setPendingPaymentsCount(snap.size),
      () => setPendingPaymentsCount(0)
    );
    return () => unsub();
  }, []);

  const navItems = [
    { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/admin/projects', label: 'Projects', icon: FolderKanban },
    { href: '/admin/donors', label: 'Donors', icon: Users },
    { href: '/admin/memberships', label: 'Memberships', icon: UserCheck },
    {
      href: '/admin/payments',
      label: 'Payments',
      icon: CreditCard,
      badge: pendingPaymentsCount > 0 ? pendingPaymentsCount : undefined,
    },
    { href: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { href: '/admin/settings', label: 'Settings', icon: Settings },
    ...(isSuperAdmin
      ? [{ href: '/admin/users', label: 'Admin Users', icon: ShieldCheck }]
      : []),
  ];

  const handleSignOut = async () => {
    await signOut();
    router.replace('/admin/login');
  };

  const renderNavLinks = (onClick?: () => void) => (
    <nav className="flex-1 space-y-1 px-3 py-4">
      {navItems.map(({ href, label, icon: Icon, badge }) => {
        const isActive = pathname === href || pathname?.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onClick}
            className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              isActive
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4" />
              {label}
            </span>
            {badge !== undefined ? (
              <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-slate-950">
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
            <Compass className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight">
              The Ultimate Yoga Studio
            </span>
            <span className="block truncate text-[11px] text-slate-400">
              Donation Admin Dashboard
            </span>
          </div>
        </div>

        {renderNavLinks()}

        <div className="border-t border-slate-800 p-4">
          <Link
            href="/"
            target="_blank"
            rel="noreferrer"
            className="mb-3 flex items-center justify-between rounded-lg bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <span>Public Website</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">
                {adminProfile?.displayName || 'Administrator'}
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {adminProfile?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign Out"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative flex w-64 max-w-full flex-col bg-slate-900 text-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
              <span className="truncate text-sm font-bold">
                The Ultimate Yoga Studio
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setSidebarOpen(false))}
            <div className="border-t border-slate-800 p-4">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold text-slate-900 lg:hidden">
              The Ultimate Yoga Studio&apos;s Donation Admin Dashboard
            </span>
          </div>

          <div className="flex items-center gap-3">
            {adminProfile?.role ? (
              <StatusBadge status={adminProfile.role} />
            ) : null}
            <span className="hidden text-xs text-slate-500 sm:inline">
              {adminProfile?.email}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
