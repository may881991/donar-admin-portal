'use client';

import React, { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { Plus, ShieldCheck, UserCog } from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { useAuth } from '@/contexts/AuthContext';
import { formatTimestamp, toMillis } from '@/lib/format';
import {
  callCreateAdminUser,
  callUpdateAdminAccount,
} from '@/services/adminApi';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import type { AdminProfile, AdminRole } from '@/types/models';

export const AdminUsersPage: React.FC = () => {
  const { user } = useAuth();
  const [admins, setAdmins] = useState<AdminProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminRole>('admin');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, COLLECTIONS.ADMIN_PROFILES),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            uid: d.id,
            ...(d.data() as Omit<AdminProfile, 'uid'>),
          }))
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setAdmins(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await callCreateAdminUser({
        email: email.trim(),
        displayName: displayName.trim(),
        role,
        password: password || undefined,
      });
      setModalOpen(false);
      setEmail('');
      setDisplayName('');
      setRole('admin');
      setPassword('');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to create admin user.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateAccount = async (
    target: AdminProfile,
    updates: { role?: AdminRole; status?: 'active' | 'disabled' }
  ) => {
    setBusyUid(target.uid);
    setError(null);
    try {
      await callUpdateAdminAccount({ uid: target.uid, ...updates });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to update admin account.'
      );
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Users & Roles
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Super Admin only. Roles are assigned via trusted Cloud Functions and
            enforced through Firebase Auth custom claims.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" />
          Add Admin Account
        </button>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : admins.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No administrator records found"
          description="Use the bootstrap script or Add Admin Account to register administrators."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Administrator</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Added</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {admins.map((admin) => {
                  const isSelf = admin.uid === user?.uid;
                  return (
                    <tr key={admin.uid} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {admin.displayName || admin.uid}{' '}
                          {isSelf ? (
                            <span className="ml-1 text-xs font-normal text-indigo-600">
                              (You)
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">
                          {admin.email || admin.uid}
                        </p>
                        {admin.permissions && admin.permissions.length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {admin.permissions.map((perm) => (
                              <span
                                key={perm}
                                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                              >
                                {perm}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={admin.role} />
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={admin.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatTimestamp(admin.createdAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          <select
                            aria-label={`Role for ${admin.email}`}
                            disabled={busyUid === admin.uid}
                            value={admin.role}
                            onChange={(e) =>
                              void handleUpdateAccount(admin, {
                                role: e.target.value as AdminRole,
                              })
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                          >
                            <option value="admin">Admin</option>
                            <option value="super_admin">Super Admin</option>
                          </select>

                          <button
                            type="button"
                            disabled={busyUid === admin.uid || isSelf}
                            onClick={() =>
                              void handleUpdateAccount(admin, {
                                status:
                                  admin.status === 'active'
                                    ? 'disabled'
                                    : 'active',
                              })
                            }
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 ${
                              admin.status === 'active'
                                ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {admin.status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Administrator Account"
        subtitle="Creates a new Firebase Auth account (or promotes an existing user) with server-verified custom claims."
      >
        <form onSubmit={handleCreateAdmin} className="space-y-4">
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Aung Kyaw"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@ultimateyogastudio.org"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Role *
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AdminRole)}
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="admin">Admin (Projects, Donors, Payments, Reports)</option>
              <option value="super_admin">Super Admin (Full System Access)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Initial Password (required for new Auth users)
            </label>
            <input
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-slate-400">
              Leave blank if promoting an existing Firebase Auth user by email.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <UserCog className="h-4 w-4" />
              {submitting ? 'Assigning…' : 'Assign Admin Role'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
