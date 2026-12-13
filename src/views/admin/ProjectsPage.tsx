'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  Archive,
  CheckCircle2,
  Edit3,
  EyeOff,
  FolderKanban,
  Globe,
  PauseCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { useAuth } from '@/contexts/AuthContext';
import { formatCurrency, toMillis } from '@/lib/format';
import { deleteProject, transitionProjectStatus } from '@/services/adminApi';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProjectFormModal } from '@/components/admin/ProjectFormModal';
import type {
  DonationProject,
  ProjectFormValues,
  ProjectStatus,
} from '@/types/models';

const ONE_THOUSAND_PATH_PRESET: Partial<ProjectFormValues> = {
  name: '၁ သောင်းလမ်း (One Thousand Path)',
  slug: 'one-thousand-path',
  shortDescription:
    'Community monthly giving initiative supporting sustainable local aid with a core contribution of 10,000 MMK per month.',
  fullDescription:
    '၁ သောင်းလမ်း (One Thousand Path) is The Ultimate Yoga Studio’s foundational community initiative enabling members to contribute 10,000 MMK every month toward verified community relief and long-term support programs.',
  objectives: [
    'Mobilize sustainable monthly contributions of 10,000 MMK from community members',
    'Maintain transparent manual payment verification and reporting',
    'Direct funds efficiently to priority community needs',
  ],
  category: 'Community Support',
  contributionAmount: 10000,
  currency: 'MMK',
  contributionFrequency: 'monthly',
  paymentReferenceInstructions:
    'Include your registered phone number or donor reference and payment month (YYYY-MM).',
  status: 'draft',
  published: false,
};

export const ProjectsPage: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [frequencyFilter, setFrequencyFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<DonationProject | null>(null);
  const [preset, setPreset] = useState<Partial<ProjectFormValues> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, COLLECTIONS.PROJECTS),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonationProject, 'id'>),
          }))
          .sort((a, b) => toMillis(b.updatedAt || b.createdAt) - toMillis(a.updatedAt || a.createdAt));
        setProjects(list);
        setLoading(false);
      },
      (err) => {
        console.error('Failed to subscribe to projects:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (frequencyFilter !== 'all' && p.contributionFrequency !== frequencyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.shortDescription || '').toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter, frequencyFilter]);

  const handleStatusChange = async (
    project: DonationProject,
    nextStatus: ProjectStatus
  ) => {
    if (!user) return;
    setBusyId(project.id);
    setActionError(null);
    try {
      await transitionProjectStatus(project.id, nextStatus, user.uid);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update project status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProject = async (project: DonationProject) => {
    if (!user || !isSuperAdmin) return;
    if (!window.confirm(`Delete project "${project.name}"? This cannot be undone.`)) {
      return;
    }
    setBusyId(project.id);
    setActionError(null);
    try {
      await deleteProject(project.id, user.uid);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete project.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const openCreate = (withPreset?: Partial<ProjectFormValues>) => {
    setEditingProject(null);
    setPreset(withPreset || null);
    setModalOpen(true);
  };

  const openEdit = (project: DonationProject) => {
    setEditingProject(project);
    setPreset(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Donation Projects
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create, configure, and control public visibility of The Ultimate Yoga
            Studio&apos;s donation initiatives.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {projects.length === 0 ? (
            <button
              type="button"
              onClick={() => openCreate(ONE_THOUSAND_PATH_PRESET)}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Sparkles className="h-4 w-4" />
              Start ၁ သောင်းလမ်း Template
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        </div>
      </div>

      {actionError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError}
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by name, slug, or category…"
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="published">Published</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>

        <select
          value={frequencyFilter}
          onChange={(e) => setFrequencyFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Frequencies</option>
          <option value="monthly">Monthly</option>
          <option value="one_time">One-time</option>
        </select>
      </div>

      {/* Project List */}
      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : filteredProjects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={projects.length === 0 ? 'No projects yet' : 'No matching projects'}
          description={
            projects.length === 0
              ? 'Create your first donation project to configure contribution amounts, bank details, and publish to the Public Website.'
              : 'Try adjusting your search query or status filters.'
          }
          action={
            projects.length === 0 ? (
              <button
                type="button"
                onClick={() => openCreate(ONE_THOUSAND_PATH_PRESET)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Sparkles className="h-4 w-4" />
                Create ၁ သောင်းလမ်း Project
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
                  <th className="px-5 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Contribution</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Visibility</th>
                  <th className="px-4 py-3 font-medium">Dates</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProjects.map((project) => (
                  <tr key={project.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        {project.imageUrl ? (
                          <img
                            src={project.imageUrl}
                            alt={project.name}
                            className="h-10 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                            <FolderKanban className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {project.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            /{project.slug} · {project.category}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-semibold text-slate-900">
                        {project.contributionAmount
                          ? formatCurrency(
                              project.contributionAmount,
                              project.currency || 'MMK'
                            )
                          : 'Flexible'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {project.contributionFrequency === 'one_time'
                          ? 'One-time'
                          : 'Monthly'}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <StatusBadge status={project.status} />
                    </td>

                    <td className="px-4 py-4">
                      {project.published &&
                      (project.status === 'active' ||
                        project.status === 'published') ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Globe className="h-3.5 w-3.5" />
                          Public
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          <EyeOff className="h-3.5 w-3.5" />
                          Hidden
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4 text-xs text-slate-500">
                      <div>Start: {project.startDate || '—'}</div>
                      {project.endDate ? <div>End: {project.endDate}</div> : null}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(project)}
                          disabled={busyId === project.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>

                        {!project.published ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(project, 'active')}
                            disabled={busyId === project.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            Publish
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(project, 'draft')}
                            disabled={busyId === project.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            Unpublish
                          </button>
                        )}

                        {project.published ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(project, 'paused')}
                            disabled={busyId === project.id}
                            title="Pause project"
                            className="rounded-lg border border-amber-200 bg-amber-50 p-1.5 text-amber-700 hover:bg-amber-100"
                          >
                            <PauseCircle className="h-4 w-4" />
                          </button>
                        ) : null}

                        {project.status !== 'completed' &&
                        project.status !== 'archived' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(project, 'completed')}
                            disabled={busyId === project.id}
                            title="Mark as completed"
                            className="rounded-lg border border-blue-200 bg-blue-50 p-1.5 text-blue-700 hover:bg-blue-100"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        ) : null}

                        {project.status !== 'archived' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(project, 'archived')}
                            disabled={busyId === project.id}
                            title="Archive project"
                            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Archive className="h-4 w-4" />
                          </button>
                        ) : null}

                        {isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteProject(project)}
                            disabled={busyId === project.id}
                            title="Delete project"
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-4 w-4" />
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

      {user ? (
        <ProjectFormModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editingProject={editingProject}
          actorUid={user.uid}
          initialPreset={preset}
        />
      ) : null}
    </div>
  );
};
