'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Eye,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { useAuth } from '@/contexts/AuthContext';
import { formatCurrency, formatTimestamp, toMillis } from '@/lib/format';
import {
  callRejectPayment,
  callVerifyPayment,
  createManualPayment,
  getPrivatePaymentScreenshotUrl,
} from '@/services/adminApi';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import type {
  DonationPayment,
  DonationProject,
  DonorRecord,
  PaymentProof,
  ProjectMembership,
} from '@/types/models';

export const PaymentsPage: React.FC = () => {
  const { user } = useAuth();
  const [payments, setPayments] = useState<DonationPayment[]>([]);
  const [proofs, setProofs] = useState<PaymentProof[]>([]);
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [memberships, setMemberships] = useState<ProjectMembership[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  // Create manual payment state
  const [createOpen, setCreateOpen] = useState(false);
  const [newDonorId, setNewDonorId] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [newMonth, setNewMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [newAmount, setNewAmount] = useState(10000);
  const [newCurrency, setNewCurrency] = useState('MMK');
  const [newMethod, setNewMethod] = useState('bank_transfer');
  const [newReference, setNewReference] = useState('');
  const [newPaymentDate, setNewPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newProofFile, setNewProofFile] = useState<File | null>(null);

  // Verification modal state
  const [selected, setSelected] = useState<DonationPayment | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [screenshotLoading, setScreenshotLoading] = useState(false);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);

  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [verifyNote, setVerifyNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const unsubPayments = onSnapshot(
      collection(db, COLLECTIONS.DONATION_PAYMENTS),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonationPayment, 'id'>),
          }))
          .sort(
            (a, b) =>
              toMillis(b.submittedAt || b.paymentDate) -
              toMillis(a.submittedAt || a.paymentDate)
          );
        setPayments(list);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubProofs = onSnapshot(
      collection(db, COLLECTIONS.PAYMENT_PROOFS),
      (snap) => {
        setProofs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PaymentProof, 'id'>),
          }))
        );
      }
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

    return () => {
      unsubPayments();
      unsubProofs();
      unsubDonors();
      unsubProjects();
      unsubMemberships();
    };
  }, []);

  const donorMap = useMemo(() => new Map(donors.map((d) => [d.id, d])), [donors]);
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (projectFilter !== 'all' && p.projectId !== projectFilter) return false;
      if (!q) return true;
      const donor = donorMap.get(p.donorId);
      const project = projectMap.get(p.projectId);
      return (
        (donor?.fullName || p.donorId).toLowerCase().includes(q) ||
        (project?.name || p.projectId).toLowerCase().includes(q) ||
        (p.transactionReference || '').toLowerCase().includes(q) ||
        (p.paymentMonth || '').toLowerCase().includes(q)
      );
    });
  }, [payments, donorMap, projectMap, search, statusFilter, projectFilter]);

  const openCreateModal = () => {
    const defaultProj = projects[0];
    setNewDonorId(donors[0]?.id || '');
    setNewProjectId(defaultProj?.id || '');
    setNewAmount(defaultProj?.contributionAmount ?? 10000);
    setNewCurrency(defaultProj?.currency || 'MMK');
    setNewMethod('bank_transfer');
    setNewReference('');
    setNewProofFile(null);
    setActionError(null);
    setCreateOpen(true);
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newDonorId || !newProjectId) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const matchedMembership = memberships.find(
        (m) =>
          m.donorId === newDonorId &&
          m.projectId === newProjectId &&
          m.status === 'active'
      );
      await createManualPayment(
        {
          donorId: newDonorId,
          projectId: newProjectId,
          membershipId: matchedMembership?.id || null,
          paymentMonth: newMonth,
          amount: Number(newAmount),
          currency: newCurrency,
          paymentMethod: newMethod,
          transactionReference: newReference,
          paymentDate: newPaymentDate,
          proofFile: newProofFile,
        },
        user.uid
      );
      setCreateOpen(false);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to record payment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openPaymentModal = async (payment: DonationPayment) => {
    setSelected(payment);
    setRejectMode(false);
    setRejectionReason('');
    setVerifyNote('');
    setActionError(null);
    setScreenshotUrl(null);
    setScreenshotError(null);

    const linkedProof = proofs.find((pr) => pr.paymentId === payment.id);
    const storagePath = payment.proofStoragePath || linkedProof?.storagePath || '';

    if (storagePath) {
      setScreenshotLoading(true);
      try {
        const url = await getPrivatePaymentScreenshotUrl(storagePath);
        setScreenshotUrl(url);
      } catch (err: unknown) {
        setScreenshotError(
          err instanceof Error
            ? err.message
            : 'Unable to load private payment proof.'
        );
      } finally {
        setScreenshotLoading(false);
      }
    }
  };

  const handleApprove = async () => {
    if (!selected) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await callVerifyPayment({
        paymentId: selected.id,
        note: verifyNote.trim() || undefined,
      });
      setSelected(null);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to verify payment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (rejectionReason.trim().length < 3) {
      setActionError('Please enter a clear rejection reason (min 3 characters).');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      await callRejectPayment({
        paymentId: selected.id,
        rejectionReason: rejectionReason.trim(),
      });
      setSelected(null);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to reject payment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedProject = selected ? projectMap.get(selected.projectId) : undefined;
  const selectedProof = selected
    ? proofs.find((pr) => pr.paymentId === selected.id)
    : undefined;
  const amountMatchesExpected =
    selected && selectedProject?.contributionAmount
      ? Number(selected.amount) === Number(selectedProject.contributionAmount)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Payment Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Verify or reject submissions in <code>donationPayments</code> &{' '}
            <code>paymentProofs</code>. Verification is enforced server-side.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={donors.length === 0 || projects.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Record Payment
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
            placeholder="Search by donor, project, month, or transaction reference…"
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>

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
      </div>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title={
            payments.length === 0
              ? 'No payment submissions yet'
              : 'No matching payments'
          }
          description={
            payments.length === 0
              ? 'Manual donation payment submissions will appear here for administrator verification.'
              : 'Try adjusting your search query or filters.'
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
                  <th className="px-4 py-3 font-medium">Month</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Payment Date</th>
                  <th className="px-4 py-3 font-medium">Submitted</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const donor = donorMap.get(p.donorId);
                  const project = projectMap.get(p.projectId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {donor?.fullName || p.donorId}
                        </p>
                        <p className="text-xs text-slate-500">
                          {donor?.email || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-800">
                        {project?.name || p.projectId}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                        {p.paymentMonth}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-slate-900">
                        {formatCurrency(p.amount, p.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {formatTimestamp(p.paymentDate)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatTimestamp(p.submittedAt)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                        {p.transactionReference || '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => void openPaymentModal(p)}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            p.status === 'pending'
                              ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {p.status === 'pending' ? 'Verify' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record Manual Payment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record Manual Payment"
        subtitle="Creates a pending payment in donationPayments and optional proof in paymentProofs."
      >
        <form onSubmit={handleCreatePayment} className="space-y-4">
          {actionError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {actionError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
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
                    {d.fullName}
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
                onChange={(e) => {
                  const id = e.target.value;
                  setNewProjectId(id);
                  const proj = projectMap.get(id);
                  if (proj?.contributionAmount) {
                    setNewAmount(proj.contributionAmount);
                  }
                  if (proj?.currency) setNewCurrency(proj.currency);
                }}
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
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Payment Month *
              </label>
              <input
                type="month"
                required
                value={newMonth}
                onChange={(e) => setNewMonth(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Amount *
              </label>
              <input
                type="number"
                required
                min={0.01}
                step="any"
                value={newAmount}
                onChange={(e) => setNewAmount(Number(e.target.value))}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Currency *
              </label>
              <input
                type="text"
                required
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value.toUpperCase())}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Payment Method
              </label>
              <select
                value={newMethod}
                onChange={(e) => setNewMethod(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="kbzpay">KBZPay</option>
                <option value="wavepay">WavePay</option>
                <option value="cash">Cash</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Payment Date
              </label>
              <input
                type="date"
                value={newPaymentDate}
                onChange={(e) => setNewPaymentDate(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Transaction Ref *
              </label>
              <input
                type="text"
                required
                value={newReference}
                onChange={(e) => setNewReference(e.target.value)}
                placeholder="TXN123456"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Payment Proof Screenshot (Optional)
            </label>
            <label className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-4 w-4" />
              {newProofFile ? newProofFile.name : 'Upload Receipt Image'}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setNewProofFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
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
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {submitting ? 'Recording…' : 'Record as Pending'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment Verification Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Payment Verification"
        subtitle={
          selected
            ? `${donorMap.get(selected.donorId)?.fullName || selected.donorId} · ${
                projectMap.get(selected.projectId)?.name || selected.projectId
              } (${selected.paymentMonth})`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {selected ? (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left: Private Screenshot Viewer */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  Private Payment Proof
                  {selectedProof ? (
                    <StatusBadge status={selectedProof.status} className="ml-1" />
                  ) : null}
                </span>
                {screenshotUrl ? (
                  <a
                    href={screenshotUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Open full image
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>

              <div className="flex min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
                {screenshotLoading ? (
                  <p className="text-xs text-slate-500">
                    Loading encrypted payment proof…
                  </p>
                ) : screenshotUrl ? (
                  <img
                    src={screenshotUrl}
                    alt="Payment proof screenshot"
                    className="max-h-[420px] w-auto rounded-lg object-contain"
                  />
                ) : (
                  <div className="text-center text-xs text-slate-500">
                    <ImageIcon className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="mt-2">
                      {screenshotError || 'No payment screenshot attached.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Details & Verification Actions */}
            <div className="space-y-5">
              {actionError ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              ) : null}

              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <dt className="text-slate-500">Status</dt>
                  <dd className="mt-1">
                    <StatusBadge status={selected.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Payment Month</dt>
                  <dd className="mt-1 font-mono font-semibold text-slate-900">
                    {selected.paymentMonth}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Submitted Amount</dt>
                  <dd className="mt-1 text-sm font-bold text-slate-900">
                    {formatCurrency(selected.amount, selected.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Project Expected Amount</dt>
                  <dd className="mt-1 font-semibold text-slate-900">
                    {selectedProject?.contributionAmount
                      ? formatCurrency(
                          selectedProject.contributionAmount,
                          selectedProject.currency || 'MMK'
                        )
                      : 'Flexible'}
                  </dd>
                  {amountMatchesExpected === false ? (
                    <span className="mt-0.5 block text-[11px] font-medium text-amber-700">
                      Amount differs from project default
                    </span>
                  ) : null}
                </div>
                <div>
                  <dt className="text-slate-500">Payment Method</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {selected.paymentMethod || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Transaction Reference</dt>
                  <dd className="mt-1 font-mono font-medium text-slate-900">
                    {selected.transactionReference || '—'}
                  </dd>
                </div>
              </dl>

              {selected.status === 'pending' ? (
                rejectMode ? (
                  <form onSubmit={handleReject} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Rejection Reason *
                      </label>
                      <textarea
                        required
                        rows={3}
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Explain why this payment cannot be verified…"
                        className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRejectMode(false)}
                        className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                      >
                        <XCircle className="h-4 w-4" />
                        {submitting ? 'Rejecting…' : 'Confirm Rejection'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Verification Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={verifyNote}
                        onChange={(e) => setVerifyNote(e.target.value)}
                        placeholder="Optional internal verification note…"
                        className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleApprove}
                        disabled={submitting}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-500 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {submitting ? 'Verifying…' : 'Approve & Verify'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectMode(true)}
                        disabled={submitting}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                  <p className="font-semibold text-slate-800">
                    Verification Record
                  </p>
                  <p className="mt-1 text-slate-600">
                    Verified by:{' '}
                    <strong className="font-mono">{selected.verifiedBy || '—'}</strong>
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    Verified at: {formatTimestamp(selected.verifiedAt, true)}
                  </p>
                  {selected.rejectionReason ? (
                    <p className="mt-2 rounded-lg bg-rose-50 p-2.5 text-rose-700">
                      <strong>Rejection Reason:</strong> {selected.rejectionReason}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
