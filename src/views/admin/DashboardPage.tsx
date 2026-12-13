'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FolderKanban,
  Globe,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import {
  formatCurrency,
  formatMonthLabel,
  formatTimestamp,
  toMillis,
} from '@/lib/format';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import type {
  DonationPayment,
  DonationProject,
  DonorRecord,
  ProjectMembership,
} from '@/types/models';

export const DashboardPage: React.FC = () => {
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [memberships, setMemberships] = useState<ProjectMembership[]>([]);
  const [payments, setPayments] = useState<DonationPayment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 4) setLoading(false);
    };

    const unsubProjects = onSnapshot(
      collection(db, COLLECTIONS.PROJECTS),
      (snap) => {
        setProjects(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonationProject, 'id'>),
          }))
        );
        markLoaded();
      },
      () => markLoaded()
    );

    const unsubDonors = onSnapshot(
      collection(db, COLLECTIONS.DONERS),
      (snap) => {
        setDonors(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonorRecord, 'id'>),
          }))
        );
        markLoaded();
      },
      () => markLoaded()
    );

    const unsubMemberships = onSnapshot(
      collection(db, COLLECTIONS.PROJECT_MEMBERSHIPS),
      (snap) => {
        setMemberships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ProjectMembership, 'id'>),
          }))
        );
        markLoaded();
      },
      () => markLoaded()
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
        markLoaded();
      },
      () => markLoaded()
    );

    return () => {
      unsubProjects();
      unsubDonors();
      unsubMemberships();
      unsubPayments();
    };
  }, []);

  const donorMap = useMemo(() => new Map(donors.map((d) => [d.id, d])), [donors]);
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const stats = useMemo(() => {
    const publishedProjects = projects.filter(
      (p) => p.published && (p.status === 'active' || p.status === 'published')
    ).length;
    const activeMemberships = memberships.filter(
      (m) => m.status === 'active'
    ).length;
    const verifiedPayments = payments.filter((p) => p.status === 'verified');
    const pendingPayments = payments.filter((p) => p.status === 'pending');
    const totalVerifiedAmount = verifiedPayments.reduce(
      (sum, p) => sum + (Number(p.amount) || 0),
      0
    );

    return {
      totalProjects: projects.length,
      publishedProjects,
      totalDonors: donors.length,
      activeMemberships,
      totalVerifiedAmount,
      verifiedCount: verifiedPayments.length,
      pendingCount: pendingPayments.length,
    };
  }, [projects, donors, memberships, payments]);

  const recentPayments = useMemo(
    () =>
      [...payments]
        .sort(
          (a, b) =>
            toMillis(b.submittedAt || b.paymentDate) -
            toMillis(a.submittedAt || a.paymentDate)
        )
        .slice(0, 6),
    [payments]
  );

  const recentDonors = useMemo(
    () =>
      [...donors]
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
        .slice(0, 6),
    [donors]
  );

  const projectPerformance = useMemo(() => {
    return projects.map((project) => {
      const activeMembers = memberships.filter(
        (m) => m.projectId === project.id && m.status === 'active'
      ).length;
      const verifiedTotal = payments
        .filter((p) => p.projectId === project.id && p.status === 'verified')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      const pendingCount = payments.filter(
        (p) => p.projectId === project.id && p.status === 'pending'
      ).length;

      return {
        project,
        activeMembers,
        verifiedTotal,
        pendingCount,
      };
    });
  }, [projects, memberships, payments]);

  const monthlySummary = useMemo(() => {
    const map = new Map<
      string,
      { month: string; verifiedAmount: number; verifiedCount: number; pendingCount: number }
    >();

    for (const p of payments) {
      const month = p.paymentMonth || 'Unknown';
      const entry = map.get(month) || {
        month,
        verifiedAmount: 0,
        verifiedCount: 0,
        pendingCount: 0,
      };
      if (p.status === 'verified') {
        entry.verifiedAmount += Number(p.amount) || 0;
        entry.verifiedCount += 1;
      } else if (p.status === 'pending') {
        entry.pendingCount += 1;
      }
      map.set(month, entry);
    }

    return Array.from(map.values())
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 6);
  }, [payments]);

  const pendingTasks = useMemo(() => {
    const tasks: Array<{
      id: string;
      title: string;
      detail: string;
      to: string;
      tone: 'amber' | 'indigo' | 'rose';
    }> = [];

    if (stats.pendingCount > 0) {
      tasks.push({
        id: 'pending-payments',
        title: `${stats.pendingCount} pending payment ${stats.pendingCount === 1 ? 'verification' : 'verifications'}`,
        detail: 'Review uploaded transfer proofs and approve or reject submissions.',
        to: '/admin/payments',
        tone: 'amber',
      });
    }

    const draftProjects = projects.filter((p) => p.status === 'draft');
    if (draftProjects.length > 0) {
      tasks.push({
        id: 'draft-projects',
        title: `${draftProjects.length} draft ${draftProjects.length === 1 ? 'project' : 'projects'} unpublished`,
        detail: 'Complete configuration and publish when ready for public visibility.',
        to: '/admin/projects',
        tone: 'indigo',
      });
    }

    const suspendedDonors = donors.filter((d) => d.accountStatus === 'suspended');
    if (suspendedDonors.length > 0) {
      tasks.push({
        id: 'suspended-donors',
        title: `${suspendedDonors.length} suspended donor ${suspendedDonors.length === 1 ? 'account' : 'accounts'}`,
        detail: 'Review suspended donor records if reactivation is requested.',
        to: '/admin/donors',
        tone: 'rose',
      });
    }

    return tasks;
  }, [stats.pendingCount, projects, donors]);

  const summaryCards = [
    {
      label: 'Total Donation Projects',
      value: String(stats.totalProjects),
      icon: FolderKanban,
      accent: 'text-indigo-600 bg-indigo-50',
      to: '/admin/projects',
    },
    {
      label: 'Published Projects',
      value: String(stats.publishedProjects),
      icon: Globe,
      accent: 'text-emerald-600 bg-emerald-50',
      to: '/admin/projects',
    },
    {
      label: 'Total Registered Donors',
      value: String(stats.totalDonors),
      icon: Users,
      accent: 'text-sky-600 bg-sky-50',
      to: '/admin/donors',
    },
    {
      label: 'Active Memberships',
      value: String(stats.activeMemberships),
      icon: UserCheck,
      accent: 'text-violet-600 bg-violet-50',
      to: '/admin/memberships',
    },
    {
      label: 'Total Verified Donations',
      value: formatCurrency(stats.totalVerifiedAmount, 'MMK'),
      sub: `${stats.verifiedCount} verified payments`,
      icon: CheckCircle2,
      accent: 'text-emerald-600 bg-emerald-50',
      to: '/admin/reports',
    },
    {
      label: 'Pending Payment Verifications',
      value: String(stats.pendingCount),
      icon: Clock,
      accent:
        stats.pendingCount > 0
          ? 'text-amber-700 bg-amber-100'
          : 'text-slate-600 bg-slate-100',
      to: '/admin/payments',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            The Ultimate Yoga Studio&apos;s Donation Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live operational overview calculated directly from Cloud Firestore.
          </p>
        </div>
        <Link
          href="/admin/projects"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-500"
        >
          Manage Projects
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.to}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {card.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                    {loading ? '—' : card.value}
                  </p>
                  {card.sub ? (
                    <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
                  ) : null}
                </div>
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Pending Tasks + Monthly Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Pending Administrative Tasks
            </h2>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>

          <div className="mt-4 space-y-3">
            {pendingTasks.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="All caught up"
                description="No pending payment verifications, unpublished drafts, or flagged donor actions."
              />
            ) : (
              pendingTasks.map((task) => (
                <Link
                  key={task.id}
                  href={task.to}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 transition hover:border-indigo-300 hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {task.detail}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Donation Summary
            </h2>
            <Link
              href="/admin/reports"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Full reports
            </Link>
          </div>

          <div className="mt-4">
            {monthlySummary.length === 0 ? (
              <EmptyState
                icon={TrendingUp}
                title="No donation records yet"
                description="Monthly verified totals will appear here once payments are submitted and verified."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="pb-2 font-medium">Month</th>
                      <th className="pb-2 font-medium">Verified Amount</th>
                      <th className="pb-2 text-right font-medium">Verified</th>
                      <th className="pb-2 text-right font-medium">Pending</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlySummary.map((row) => (
                      <tr key={row.month}>
                        <td className="py-2.5 font-medium text-slate-900">
                          {formatMonthLabel(row.month)}
                        </td>
                        <td className="py-2.5 font-semibold text-emerald-700">
                          {formatCurrency(row.verifiedAmount, 'MMK')}
                        </td>
                        <td className="py-2.5 text-right text-slate-600">
                          {row.verifiedCount}
                        </td>
                        <td className="py-2.5 text-right text-amber-600">
                          {row.pendingCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Project Performance Overview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Project Performance Overview
          </h2>
          <Link
            href="/admin/projects"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            View all projects
          </Link>
        </div>

        <div className="mt-4">
          {projectPerformance.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title="No donation projects created"
              description="Create your first initiative such as ၁ သောင်းလမ်း (One Thousand Path) to start tracking performance."
              action={
                <Link
                  href="/admin/projects"
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Create Project
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="pb-2.5 font-medium">Project</th>
                    <th className="pb-2.5 font-medium">Status</th>
                    <th className="pb-2.5 font-medium">Contribution</th>
                    <th className="pb-2.5 text-right font-medium">Active Members</th>
                    <th className="pb-2.5 text-right font-medium">Pending</th>
                    <th className="pb-2.5 text-right font-medium">Verified Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {projectPerformance.map(
                    ({ project, activeMembers, verifiedTotal, pendingCount }) => (
                      <tr key={project.id} className="hover:bg-slate-50">
                        <td className="py-3">
                          <p className="font-medium text-slate-900">
                            {project.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {project.category}
                          </p>
                        </td>
                        <td className="py-3">
                          <StatusBadge status={project.status} />
                        </td>
                        <td className="py-3 text-slate-600">
                          {project.contributionAmount
                            ? formatCurrency(
                                project.contributionAmount,
                                project.currency || 'MMK'
                              )
                            : 'Flexible'}
                        </td>
                        <td className="py-3 text-right font-medium text-slate-900">
                          {activeMembers}
                        </td>
                        <td className="py-3 text-right text-amber-600">
                          {pendingCount}
                        </td>
                        <td className="py-3 text-right font-semibold text-emerald-700">
                          {formatCurrency(
                            verifiedTotal,
                            project.currency || 'MMK'
                          )}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Recent Payments & Recent Donors */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Payment Submissions
            </h2>
            <Link
              href="/admin/payments"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              View all
            </Link>
          </div>

          <div className="mt-4">
            {recentPayments.length === 0 ? (
              <EmptyState
                icon={CreditCard}
                title="No payment submissions yet"
                description="Manual payment submissions from donors will appear here for review."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentPayments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">
                        {donorMap.get(payment.donorId)?.fullName || payment.donorId}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {projectMap.get(payment.projectId)?.name || payment.projectId} ·{' '}
                        {payment.paymentMonth}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-slate-900">
                        {formatCurrency(payment.amount, payment.currency)}
                      </p>
                      <StatusBadge status={payment.status} className="mt-0.5" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Donor Registrations
            </h2>
            <Link
              href="/admin/donors"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              View all
            </Link>
          </div>

          <div className="mt-4">
            {recentDonors.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No registered donors yet"
                description="New donor profiles will appear here once donors register."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentDonors.map((donor) => (
                  <li
                    key={donor.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">
                        {donor.fullName}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {donor.email}
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={donor.accountStatus} />
                      <p className="mt-1 text-xs text-slate-400">
                        {formatTimestamp(donor.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
