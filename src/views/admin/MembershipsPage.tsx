'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { Eye, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { useAuth } from '@/contexts/AuthContext';
import { formatTimestamp, toMillis } from '@/lib/format';
import {
  callUpdateMembershipStatus,
  createMembership,
  deleteMembership,
} from '@/services/adminApi';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import type {
  DonationProject,
  DonorRecord,
  MembershipStatus,
  ProjectMembership,
} from '@/types/models';

export const MembershipsPage: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const [memberships, setMemberships] = useState<ProjectMembership[]>([]);
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [newDonorId, setNewDonorId] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [newStatus, setNewStatus] = useState<MembershipStatus>('active');

  const [selected, setSelected] = useState<ProjectMembership | null>(null);
  const [nextStatus, setNextStatus] = useState<MembershipStatus>('active');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubMemberships = onSnapshot(
      collection(db, COLLECTIONS.PROJECT_MEMBERSHIPS),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ProjectMembership, 'id'>),
          }))
          .sort((a, b) => toMillis(b.joinedAt) - toMillis(a.joinedAt));
        setMemberships(list);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubDonors = onSnapshot(collection(db, COLLECTIONS.DONERS), (snap) => {
      setDonors(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DonorRecord, 'id'>),
        }))
      );
    });

    const unsubProjects = onSnapshot(collection(db, COLLECTIONS.PROJECTS), (snap) => {
      setProjects(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DonationProject, 'id'>),
        }))
      );
    });

    return () => {
      unsubMemberships();
      unsubDonors();
      unsubProjects();
    };
  }, []);

  const donorMap = useMemo(() => new Map(donors.map((d) => [d.id, d])), [donors]);
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberships.filter((m) => {
      if (projectFilter !== 'all' && m.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      const donor = donorMap.get(m.donorId);
      const project = projectMap.get(m.projectId);
      return (
        (donor?.fullName || m.donorId).toLowerCase().includes(q) ||
        (donor?.email || '').toLowerCase().includes(q) ||
        (project?.name || m.projectId).toLowerCase().includes(q)
      );
    });
  }, [memberships, donorMap, projectMap, search, projectFilter, statusFilter]);

  const openCreateModal = () => {
    setNewDonorId(donors[0]?.id || '');
    setNewProjectId(projects[0]?.id || '');
    setNewStatus('active');
    setError(null);
    setCreateOpen(true);
  };

  const handleCreateMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newDonorId || !newProjectId) return;
    setSaving(true);
    setError(null);
    try {
      await createMembership(
        {
          donorId: newDonorId,
          projectId: newProjectId,
          status: newStatus,
        },
        user.uid
      );
      setCreateOpen(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to create membership.'
      );
    } finally {
      setSaving(false);
    }
  };

  const openDetail = (membership: ProjectMembership) => {
    setSelected(membership);
    setNextStatus(membership.status);
    setReason('');
    setError(null);
  };

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (nextStatus === selected.status) {
      setSelected(null);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await callUpdateMembershipStatus({
        membershipId: selected.id,
        status: nextStatus,
        reason: reason.trim() || undefined,
      });
      setSelected(null);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to update membership status.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (membership: ProjectMembership) => {
    if (!user || !isSuperAdmin) return;
    if (!window.confirm('Delete this membership record?')) return;
    try {
      await deleteMembership(membership.id, user.uid);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete membership.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Membership Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage donor enrollments in <code>projectMemberships</code>. Duplicate
            active memberships per donor and project are prevented.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={donors.length === 0 || projects.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add Membership
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by donor name, email, or project…"
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={
            memberships.length === 0
              ? 'No project memberships yet'
              : 'No matching memberships'
          }
          description={
            memberships.length === 0
              ? 'Create a project membership to enroll a donor into a donation project.'
              : 'Try adjusting your search or filter criteria.'
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Donor</th>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Joined Date</th>
                  <th className="px-4 py-3 font-medium">Membership Status</th>
                  <th className="px-4 py-3 font-medium">Latest Payment</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => {
                  const donor = donorMap.get(m.donorId);
                  const project = projectMap.get(m.projectId);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {donor?.fullName || m.donorId}
                        </p>
                        <p className="text-xs text-slate-500">
                          {donor?.email || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">
                        {project?.name || m.projectId}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatTimestamp(m.joinedAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={m.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        {m.lastPaymentStatus ? (
                          <div className="flex items-center gap-2">
                            <StatusBadge status={m.lastPaymentStatus} />
                            {m.lastPaymentMonth ? (
                              <span className="text-xs text-slate-500">
                                {m.lastPaymentMonth}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No payments yet
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetail(m)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Manage
                          </button>
                          {isSuperAdmin ? (
                            <button
                              type="button"
                              onClick={() => void handleDelete(m)}
                              title="Delete membership"
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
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

      {/* Create Membership Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Project Membership"
        subtitle="Creates a membership record in projectMemberships."
      >
        <form onSubmit={handleCreateMembership} className="space-y-4">
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Donor *
            </label>
            <select
              required
              value={newDonorId}
              onChange={(e) => setNewDonorId(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select donor…</option>
              {donors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} ({d.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Project *
            </label>
            <select
              required
              value={newProjectId}
              onChange={(e) => setNewProjectId(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select project…</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Initial Status
            </label>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as MembershipStatus)}
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Creating…' : 'Create Membership'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Membership Detail & Status Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Membership Details"
        subtitle={
          selected
            ? `${donorMap.get(selected.donorId)?.fullName || selected.donorId} · ${
                projectMap.get(selected.projectId)?.name || selected.projectId
              }`
            : undefined
        }
      >
        {selected ? (
          <div className="space-y-6">
            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            ) : null}

            <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Donor</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {donorMap.get(selected.donorId)?.fullName || selected.donorId}
                </dd>
                <dd className="text-xs text-slate-500">
                  {donorMap.get(selected.donorId)?.email || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Project</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {projectMap.get(selected.projectId)?.name || selected.projectId}
                </dd>
                <dd className="text-xs text-slate-500">
                  Joined {formatTimestamp(selected.joinedAt)}
                </dd>
              </div>
            </dl>

            <form onSubmit={handleSaveStatus} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Membership Status
                </label>
                <select
                  value={nextStatus}
                  onChange={(e) =>
                    setNextStatus(e.target.value as MembershipStatus)
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Status Change Note (Optional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason for pausing, cancelling, or reactivating…"
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
                >
                  {saving ? 'Updating…' : 'Update Status'}
                </button>
              </div>
            </form>

            {selected.statusHistory && selected.statusHistory.length > 0 ? (
              <div className="border-t border-slate-200 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Status History
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {selected.statusHistory.map((entry, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                    >
                      <div>
                        <StatusBadge status={entry.status} />
                        {entry.reason ? (
                          <span className="ml-2 text-slate-600">
                            — {entry.reason}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-slate-400">
                        {entry.changedBy} · {formatTimestamp(entry.changedAt, true)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
