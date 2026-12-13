'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  Download,
  Edit3,
  Eye,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldBan,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { useAuth } from '@/contexts/AuthContext';
import { downloadCsv } from '@/lib/csv';
import { formatCurrency, formatTimestamp, toMillis } from '@/lib/format';
import {
  callUpdateDonorAccountStatus,
  createDonor,
  deleteDonor,
  updateDonor,
} from '@/services/adminApi';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import type {
  DonationPayment,
  DonationProject,
  DonorAccountStatus,
  DonorFormValues,
  DonorRecord,
  ProjectMembership,
} from '@/types/models';

const EMPTY_DONOR_FORM: DonorFormValues = {
  fullName: '',
  email: '',
  phone: '',
  accountStatus: 'active',
};

export const DonorsPage: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [memberships, setMemberships] = useState<ProjectMembership[]>([]);
  const [payments, setPayments] = useState<DonationPayment[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedDonor, setSelectedDonor] = useState<DonorRecord | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingDonor, setEditingDonor] = useState<DonorRecord | null>(null);
  const [form, setForm] = useState<DonorFormValues>(EMPTY_DONOR_FORM);
  const [saving, setSaving] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubDonors = onSnapshot(
      collection(db, COLLECTIONS.DONERS),
      (snap) => {
        setDonors(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<DonorRecord, 'id'>) }))
            .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
        );
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubProjects = onSnapshot(collection(db, COLLECTIONS.PROJECTS), (snap) => {
      setProjects(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DonationProject, 'id'>),
        }))
      );
    });

    const unsubMemberships = onSnapshot(
      collection(db, COLLECTIONS.PROJECT_MEMBERSHIPS),
      (snap) => {
        setMemberships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ProjectMembership, 'id'>),
          }))
        );
      }
    );

    const unsubPayments = onSnapshot(
      collection(db, COLLECTIONS.DONATION_PAYMENTS),
      (snap) => {
        setPayments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonationPayment, 'id'>),
          }))
        );
      }
    );

    return () => {
      unsubDonors();
      unsubProjects();
      unsubMemberships();
      unsubPayments();
    };
  }, []);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const enrichedDonors = useMemo(() => {
    return donors.map((donor) => {
      const donorMemberships = memberships.filter((m) => m.donorId === donor.id);
      const donorPayments = payments.filter((p) => p.donorId === donor.id);
      const verifiedTotal = donorPayments
        .filter((p) => p.status === 'verified')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

      return {
        donor,
        joinedProjectsCount: donorMemberships.length,
        verifiedTotal,
        memberships: donorMemberships,
        payments: donorPayments.sort(
          (a, b) =>
            toMillis(b.submittedAt || b.paymentDate) -
            toMillis(a.submittedAt || a.paymentDate)
        ),
      };
    });
  }, [donors, memberships, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedDonors.filter(({ donor }) => {
      if (statusFilter !== 'all' && donor.accountStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (donor.fullName || '').toLowerCase().includes(q) ||
        (donor.email || '').toLowerCase().includes(q) ||
        (donor.phone || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedDonors, search, statusFilter]);

  const selectedEnriched = useMemo(
    () =>
      selectedDonor
        ? enrichedDonors.find((e) => e.donor.id === selectedDonor.id) || null
        : null,
    [selectedDonor, enrichedDonors]
  );

  const openCreateModal = () => {
    setEditingDonor(null);
    setForm(EMPTY_DONOR_FORM);
    setError(null);
    setFormOpen(true);
  };

  const openEditModal = (donor: DonorRecord) => {
    setEditingDonor(donor);
    setForm({
      fullName: donor.fullName || '',
      email: donor.email || '',
      phone: donor.phone || '',
      accountStatus: donor.accountStatus || 'active',
    });
    setError(null);
    setFormOpen(true);
  };

  const handleSaveDonor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      if (editingDonor) {
        await updateDonor(editingDonor.id, form, user.uid);
      } else {
        await createDonor(form, user.uid);
      }
      setFormOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save donor.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (
    donor: DonorRecord,
    nextStatus: DonorAccountStatus
  ) => {
    const confirmed = window.confirm(
      `Are you sure you want to ${nextStatus === 'suspended' ? 'suspend' : 'activate'} donor "${donor.fullName}"?`
    );
    if (!confirmed) return;

    setBusyId(donor.id);
    setError(null);
    try {
      await callUpdateDonorAccountStatus({
        donorId: donor.id,
        accountStatus: nextStatus,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to update donor status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDonor = async (donor: DonorRecord) => {
    if (!user || !isSuperAdmin) return;
    if (!window.confirm(`Delete donor "${donor.fullName}"?`)) return;
    setBusyId(donor.id);
    setError(null);
    try {
      await deleteDonor(donor.id, user.uid);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete donor.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `ultimate-yoga-studio-donors-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Full Name',
        'Email',
        'Phone',
        'Created At',
        'Account Status',
        'Joined Projects',
        'Total Verified Contributions',
      ],
      filtered.map(({ donor, joinedProjectsCount, verifiedTotal }) => [
        donor.fullName,
        donor.email,
        donor.phone || '',
        formatTimestamp(donor.createdAt),
        donor.accountStatus,
        joinedProjectsCount,
        verifiedTotal,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Donor Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage donor records in <code>doners</code>. Personal details are
            strictly protected and never exposed publicly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Add Donor
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search donors by name, email, or phone…"
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Account Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={donors.length === 0 ? 'No registered donors yet' : 'No matching donors'}
          description={
            donors.length === 0
              ? 'Add a donor or wait for records in the doners collection.'
              : 'Try adjusting your search or status filter.'
          }
          action={
            donors.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Add First Donor
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Donor</th>
                  <th className="px-4 py-3 font-medium">Phone</th>
                  <th className="px-4 py-3 font-medium">Registered</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Projects</th>
                  <th className="px-4 py-3 text-right font-medium">Verified Total</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ donor, joinedProjectsCount, verifiedTotal }) => (
                  <tr key={donor.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{donor.fullName}</p>
                      <p className="text-xs text-slate-500">{donor.email}</p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {donor.phone || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatTimestamp(donor.createdAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={donor.accountStatus} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                      {joinedProjectsCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-emerald-700">
                      {formatCurrency(verifiedTotal, 'MMK')}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedDonor(donor)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Profile
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(donor)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>

                        {donor.accountStatus === 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(donor, 'suspended')}
                            disabled={busyId === donor.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <ShieldBan className="h-3.5 w-3.5" />
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(donor, 'active')}
                            disabled={busyId === donor.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Activate
                          </button>
                        )}

                        {isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteDonor(donor)}
                            disabled={busyId === donor.id}
                            title="Delete donor"
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Donor Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingDonor ? 'Edit Donor' : 'Add Donor'}
        subtitle="Creates or updates a donor document in the doners collection."
      >
        <form onSubmit={handleSaveDonor} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
              placeholder="Ada Lovelace"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Email *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="ada@example.com"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Phone
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+15555555555"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Account Status
              </label>
              <select
                value={form.accountStatus}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    accountStatus: e.target.value as DonorAccountStatus,
                  }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingDonor ? 'Save Changes' : 'Create Donor'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Donor Profile Modal */}
      <Modal
        open={Boolean(selectedEnriched)}
        onClose={() => setSelectedDonor(null)}
        title={selectedEnriched?.donor.fullName || 'Donor Profile'}
        subtitle="Private donor record, joined projects, and complete payment history."
        maxWidthClass="max-w-3xl"
      >
        {selectedEnriched ? (
          <div className="space-y-6">
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2 text-slate-700">
                  <Mail className="h-4 w-4 text-slate-400" />
                  <span>{selectedEnriched.donor.email}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Phone className="h-4 w-4 text-slate-400" />
                  <span>{selectedEnriched.donor.phone || 'Not provided'}</span>
                </div>
              </div>
              <div className="space-y-1.5 text-sm sm:text-right">
                <div>
                  <StatusBadge status={selectedEnriched.donor.accountStatus} />
                </div>
                <p className="text-xs text-slate-500">
                  Registered: {formatTimestamp(selectedEnriched.donor.createdAt)}
                </p>
                <p className="text-sm font-bold text-emerald-700">
                  Verified Contributions:{' '}
                  {formatCurrency(selectedEnriched.verifiedTotal, 'MMK')}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Joined Projects ({selectedEnriched.memberships.length})
              </h3>
              {selectedEnriched.memberships.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  This donor has not joined any projects yet.
                </p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {selectedEnriched.memberships.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {projectMap.get(m.projectId)?.name || m.projectId}
                        </p>
                        <p className="text-xs text-slate-500">
                          Joined {formatTimestamp(m.joinedAt)}
                        </p>
                      </div>
                      <StatusBadge status={m.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Payment History ({selectedEnriched.payments.length})
              </h3>
              {selectedEnriched.payments.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No payments submitted yet.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Project</th>
                        <th className="px-3 py-2 font-medium">Month</th>
                        <th className="px-3 py-2 font-medium">Amount</th>
                        <th className="px-3 py-2 font-medium">Reference</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedEnriched.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {projectMap.get(p.projectId)?.name || p.projectId}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{p.paymentMonth}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {formatCurrency(p.amount, p.currency)}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-500">
                            {p.transactionReference || '—'}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge status={p.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
