'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { BarChart3, Download } from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { downloadCsv } from '@/lib/csv';
import { formatCurrency, formatMonthLabel, formatTimestamp, toMillis } from '@/lib/format';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import type {
  DonationPayment,
  DonationProject,
  DonorRecord,
  ProjectMembership,
} from '@/types/models';

type ReportCategory =
  | 'monthly'
  | 'project'
  | 'donor'
  | 'pending'
  | 'verified'
  | 'rejected';

const REPORT_TABS: Array<{ id: ReportCategory; label: string }> = [
  { id: 'monthly', label: 'Monthly Donation Report' },
  { id: 'project', label: 'Project Contribution Report' },
  { id: 'donor', label: 'Donor Participation Report' },
  { id: 'pending', label: 'Pending Payment Report' },
  { id: 'verified', label: 'Verified Payment Report' },
  { id: 'rejected', label: 'Rejected Payment Report' },
];

export const ReportsPage: React.FC = () => {
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [memberships, setMemberships] = useState<ProjectMembership[]>([]);
  const [payments, setPayments] = useState<DonationPayment[]>([]);

  const [category, setCategory] = useState<ReportCategory>('monthly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [frequencyFilter, setFrequencyFilter] = useState('all');

  useEffect(() => {
    const unsub1 = onSnapshot(collection(db, COLLECTIONS.PROJECTS), (snap) => {
      setProjects(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DonationProject, 'id'>),
        }))
      );
    });
    const unsub2 = onSnapshot(collection(db, COLLECTIONS.DONERS), (snap) => {
      setDonors(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DonorRecord, 'id'>),
        }))
      );
    });
    const unsub3 = onSnapshot(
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
    const unsub4 = onSnapshot(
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
      unsub1();
      unsub2();
      unsub3();
      unsub4();
    };
  }, []);

  const donorMap = useMemo(() => new Map(donors.map((d) => [d.id, d])), [donors]);
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const filteredPayments = useMemo(() => {
    const fromMs = fromDate ? Date.parse(`${fromDate}T00:00:00Z`) : 0;
    const toMs = toDate ? Date.parse(`${toDate}T23:59:59Z`) : 0;

    return payments.filter((p) => {
      if (projectFilter !== 'all' && p.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      const proj = projectMap.get(p.projectId);
      if (
        frequencyFilter !== 'all' &&
        (proj?.contributionFrequency || 'monthly') !== frequencyFilter
      ) {
        return false;
      }
      const payMs = toMillis(p.paymentDate || p.submittedAt);
      if (fromMs && payMs && payMs < fromMs) return false;
      if (toMs && payMs && payMs > toMs) return false;
      return true;
    });
  }, [payments, projectMap, projectFilter, statusFilter, frequencyFilter, fromDate, toDate]);

  // Strict summary metrics: NEVER count pending or rejected as verified donations
  const summary = useMemo(() => {
    const verified = filteredPayments.filter((p) => p.status === 'verified');
    const pending = filteredPayments.filter((p) => p.status === 'pending');
    const rejected = filteredPayments.filter((p) => p.status === 'rejected');

    const totalVerifiedAmount = verified.reduce(
      (sum, p) => sum + (Number(p.amount) || 0),
      0
    );
    const totalPendingAmount = pending.reduce(
      (sum, p) => sum + (Number(p.amount) || 0),
      0
    );

    const activeMembershipsCount = memberships.filter(
      (m) =>
        m.status === 'active' &&
        (projectFilter === 'all' || m.projectId === projectFilter)
    ).length;

    return {
      totalVerifiedAmount,
      totalPendingAmount,
      totalRejectedCount: rejected.length,
      totalDonorsCount: donors.length,
      activeMembershipsCount,
    };
  }, [filteredPayments, donors.length, memberships, projectFilter]);

  const monthlyRows = useMemo(() => {
    const map = new Map<
      string,
      {
        month: string;
        verifiedAmount: number;
        verifiedCount: number;
        pendingAmount: number;
        pendingCount: number;
        rejectedCount: number;
      }
    >();

    for (const p of filteredPayments) {
      const month = p.paymentMonth || 'Unknown';
      const entry = map.get(month) || {
        month,
        verifiedAmount: 0,
        verifiedCount: 0,
        pendingAmount: 0,
        pendingCount: 0,
        rejectedCount: 0,
      };
      if (p.status === 'verified') {
        entry.verifiedAmount += Number(p.amount) || 0;
        entry.verifiedCount += 1;
      } else if (p.status === 'pending') {
        entry.pendingAmount += Number(p.amount) || 0;
        entry.pendingCount += 1;
      } else if (p.status === 'rejected') {
        entry.rejectedCount += 1;
      }
      map.set(month, entry);
    }

    return Array.from(map.values()).sort((a, b) =>
      b.month.localeCompare(a.month)
    );
  }, [filteredPayments]);

  const projectRows = useMemo(() => {
    return projects
      .filter((p) => projectFilter === 'all' || p.id === projectFilter)
      .filter(
        (p) =>
          frequencyFilter === 'all' ||
          (p.contributionFrequency || 'monthly') === frequencyFilter
      )
      .map((project) => {
        const projPayments = filteredPayments.filter(
          (p) => p.projectId === project.id
        );
        const verifiedAmount = projPayments
          .filter((p) => p.status === 'verified')
          .reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const pendingAmount = projPayments
          .filter((p) => p.status === 'pending')
          .reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const rejectedCount = projPayments.filter(
          (p) => p.status === 'rejected'
        ).length;
        const activeMembers = memberships.filter(
          (m) => m.projectId === project.id && m.status === 'active'
        ).length;

        return {
          project,
          activeMembers,
          verifiedAmount,
          pendingAmount,
          rejectedCount,
        };
      });
  }, [projects, filteredPayments, memberships, projectFilter, frequencyFilter]);

  const donorRows = useMemo(() => {
    return donors.map((donor) => {
      const donorPayments = filteredPayments.filter(
        (p) => p.donorId === donor.id
      );
      const verifiedAmount = donorPayments
        .filter((p) => p.status === 'verified')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const verifiedCount = donorPayments.filter(
        (p) => p.status === 'verified'
      ).length;
      const activeMemberships = memberships.filter(
        (m) => m.donorId === donor.id && m.status === 'active'
      ).length;
      return {
        donor,
        activeMemberships,
        verifiedCount,
        verifiedAmount,
      };
    });
  }, [donors, filteredPayments, memberships]);

  const statusFilteredPayments = useMemo(() => {
    if (category === 'pending') {
      return filteredPayments.filter((p) => p.status === 'pending');
    }
    if (category === 'verified') {
      return filteredPayments.filter((p) => p.status === 'verified');
    }
    if (category === 'rejected') {
      return filteredPayments.filter((p) => p.status === 'rejected');
    }
    return filteredPayments;
  }, [filteredPayments, category]);

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (category === 'monthly') {
      downloadCsv(
        `monthly-donation-report-${stamp}.csv`,
        [
          'Payment Month',
          'Verified Amount (MMK)',
          'Verified Count',
          'Pending Amount (MMK)',
          'Pending Count',
          'Rejected Count',
        ],
        monthlyRows.map((r) => [
          r.month,
          r.verifiedAmount,
          r.verifiedCount,
          r.pendingAmount,
          r.pendingCount,
          r.rejectedCount,
        ])
      );
      return;
    }

    if (category === 'project') {
      downloadCsv(
        `project-contribution-report-${stamp}.csv`,
        [
          'Project Name',
          'Status',
          'Frequency',
          'Active Memberships',
          'Verified Amount (MMK)',
          'Pending Amount (MMK)',
          'Rejected Count',
        ],
        projectRows.map((r) => [
          r.project.name,
          r.project.status,
          r.project.contributionFrequency || 'monthly',
          r.activeMembers,
          r.verifiedAmount,
          r.pendingAmount,
          r.rejectedCount,
        ])
      );
      return;
    }

    if (category === 'donor') {
      downloadCsv(
        `donor-participation-report-${stamp}.csv`,
        [
          'Donor Name',
          'Email',
          'Account Status',
          'Active Memberships',
          'Verified Payments Count',
          'Verified Amount (MMK)',
        ],
        donorRows.map((r) => [
          r.donor.fullName,
          r.donor.email,
          r.donor.accountStatus,
          r.activeMemberships,
          r.verifiedCount,
          r.verifiedAmount,
        ])
      );
      return;
    }

    downloadCsv(
      `${category}-payments-report-${stamp}.csv`,
      [
        'Donor Name',
        'Project Name',
        'Payment Month',
        'Amount',
        'Currency',
        'Frequency',
        'Payment Date',
        'Status',
        'Transaction Reference',
        'Rejection Reason',
      ],
      statusFilteredPayments.map((p) => [
        donorMap.get(p.donorId)?.fullName || p.donorId,
        projectMap.get(p.projectId)?.name || p.projectId,
        p.paymentMonth,
        p.amount,
        p.currency,
        projectMap.get(p.projectId)?.contributionFrequency || 'monthly',
        formatTimestamp(p.paymentDate),
        p.status,
        p.transactionReference,
        p.rejectionReason || '',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Reports & Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Financial and participation reports generated strictly from real
            Firestore records. Pending and rejected payments are never counted
            as verified donations.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Total Verified Amount</p>
          <p className="mt-1.5 text-xl font-bold text-emerald-700">
            {formatCurrency(summary.totalVerifiedAmount, 'MMK')}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Total Pending Amount</p>
          <p className="mt-1.5 text-xl font-bold text-amber-600">
            {formatCurrency(summary.totalPendingAmount, 'MMK')}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Rejected Submissions</p>
          <p className="mt-1.5 text-xl font-bold text-rose-600">
            {summary.totalRejectedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Registered Donors</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">
            {summary.totalDonorsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Active Memberships</p>
          <p className="mt-1.5 text-xl font-bold text-indigo-700">
            {summary.activeMembershipsCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block text-xs font-medium text-slate-500">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500">Project</label>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500">Payment Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500">Frequency</label>
          <select
            value={frequencyFilter}
            onChange={(e) => setFrequencyFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="all">All Frequencies</option>
            <option value="monthly">Monthly</option>
            <option value="one_time">One-time</option>
          </select>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategory(tab.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              category === tab.id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {category === 'monthly' ? (
          monthlyRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={BarChart3}
                title="No monthly data"
                description="No payment records match the selected filters."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Month</th>
                    <th className="px-4 py-3 text-right font-medium">Verified Amount</th>
                    <th className="px-4 py-3 text-right font-medium">Verified Count</th>
                    <th className="px-4 py-3 text-right font-medium">Pending Amount</th>
                    <th className="px-4 py-3 text-right font-medium">Pending Count</th>
                    <th className="px-5 py-3 text-right font-medium">Rejected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyRows.map((row) => (
                    <tr key={row.month}>
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {formatMonthLabel(row.month)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {formatCurrency(row.verifiedAmount, 'MMK')}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {row.verifiedCount}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-700">
                        {formatCurrency(row.pendingAmount, 'MMK')}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-600">
                        {row.pendingCount}
                      </td>
                      <td className="px-5 py-3 text-right text-rose-600">
                        {row.rejectedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : category === 'project' ? (
          projectRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={BarChart3}
                title="No project contribution data"
                description="No projects match the selected filters."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Project</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Frequency</th>
                    <th className="px-4 py-3 text-right font-medium">Active Members</th>
                    <th className="px-4 py-3 text-right font-medium">Verified Amount</th>
                    <th className="px-4 py-3 text-right font-medium">Pending Amount</th>
                    <th className="px-5 py-3 text-right font-medium">Rejected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {projectRows.map((row) => (
                    <tr key={row.project.id}>
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {row.project.name}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.project.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {row.project.contributionFrequency === 'monthly'
                          ? 'Monthly'
                          : 'One-time'}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900">
                        {row.activeMembers}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {formatCurrency(
                          row.verifiedAmount,
                          row.project.currency || 'MMK'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-700">
                        {formatCurrency(
                          row.pendingAmount,
                          row.project.currency || 'MMK'
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-rose-600">
                        {row.rejectedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : category === 'donor' ? (
          donorRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={BarChart3}
                title="No donor participation records"
                description="Registered donors will appear here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Donor</th>
                    <th className="px-4 py-3 font-medium">Account Status</th>
                    <th className="px-4 py-3 text-right font-medium">Active Memberships</th>
                    <th className="px-4 py-3 text-right font-medium">Verified Payments</th>
                    <th className="px-5 py-3 text-right font-medium">Verified Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {donorRows.map((row) => (
                    <tr key={row.donor.id}>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {row.donor.fullName}
                        </p>
                        <p className="text-xs text-slate-500">{row.donor.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.donor.accountStatus} />
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {row.activeMemberships}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {row.verifiedCount}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-emerald-700">
                        {formatCurrency(row.verifiedAmount, 'MMK')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : statusFilteredPayments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BarChart3}
              title={`No ${category} payments`}
              description="No payment records match the selected filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Donor</th>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Month</th>
                  <th className="px-4 py-3 font-medium">Payment Date</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-5 py-3 font-medium">
                    {category === 'rejected' ? 'Rejection Reason' : 'Status'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {statusFilteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {donorMap.get(p.donorId)?.fullName || p.donorId}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {projectMap.get(p.projectId)?.name || p.projectId}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {p.paymentMonth}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatTimestamp(p.paymentDate)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatCurrency(p.amount, p.currency)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {p.transactionReference || '—'}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {category === 'rejected' ? (
                        <span className="text-rose-700">
                          {p.rejectionReason || '—'}
                        </span>
                      ) : (
                        <StatusBadge status={p.status} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
