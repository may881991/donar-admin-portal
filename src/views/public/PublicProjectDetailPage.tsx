'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  CreditCard,
  HeartHandshake,
  Info,
} from 'lucide-react';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { formatCurrency } from '@/lib/format';
import type { DonationProject } from '@/types/models';

export const PublicProjectDetailPage: React.FC = () => {
  const params = useParams<{ slug: string }>();
  const slug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const [project, setProject] = useState<DonationProject | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug || !isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      try {
        const q = query(
          collection(db, COLLECTIONS.PROJECTS),
          where('slug', '==', slug),
          where('published', '==', true),
          where('status', 'in', ['active', 'published']),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          if (!snap.empty) {
            const docSnap = snap.docs[0];
            setProject({
              id: docSnap.id,
              ...(docSnap.data() as Omit<DonationProject, 'id'>),
            });
          } else {
            setProject(null);
          }
        }
      } catch (err) {
        console.error('Failed to load public project:', err);
        if (!cancelled) setProject(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Compass className="h-5 w-5 text-indigo-600" />
            The Ultimate Yoga Studio
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            All Projects
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {loading ? (
          <div className="h-96 animate-pulse rounded-2xl bg-white" />
        ) : !project ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <h1 className="text-xl font-bold text-slate-900">Project not found</h1>
            <p className="mt-2 text-sm text-slate-500">
              This project may be unpublished, archived, or does not exist.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                {project.imageUrl ? (
                  <img
                    src={project.imageUrl}
                    alt={project.name}
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/9] w-full items-center justify-center bg-indigo-50 text-indigo-400">
                    <HeartHandshake className="h-16 w-16" />
                  </div>
                )}

                <div className="p-6 sm:p-8">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                      {project.category}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                      Active Initiative
                    </span>
                  </div>

                  <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
                    {project.name}
                  </h1>
                  <p className="mt-3 text-base text-slate-600">
                    {project.shortDescription}
                  </p>

                  {project.fullDescription ? (
                    <div className="mt-6 border-t border-slate-100 pt-6">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                        About This Project
                      </h2>
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                        {project.fullDescription}
                      </p>
                    </div>
                  ) : null}

                  {project.objectives && project.objectives.length > 0 ? (
                    <div className="mt-6 border-t border-slate-100 pt-6">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                        Project Objectives
                      </h2>
                      <ul className="mt-3 space-y-2.5">
                        {project.objectives.map((obj, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 text-sm text-slate-700"
                          >
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                            <span>{obj}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <aside className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Contribution Details
                </span>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {project.contributionAmount
                    ? formatCurrency(
                        project.contributionAmount,
                        project.currency || 'MMK'
                      )
                    : 'Flexible'}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {project.contributionFrequency === 'monthly'
                    ? 'Recurring monthly contribution'
                    : 'One-time contribution'}
                </p>

                <div className="mt-5 space-y-3 border-t border-slate-100 pt-5 text-sm">
                  <div className="flex items-center gap-2 text-slate-600">
                    <Calendar className="h-4 w-4 text-slate-400" />
                    <span>
                      Starts: <strong className="text-slate-900">{project.startDate || 'Ongoing'}</strong>
                    </span>
                  </div>
                  {project.endDate ? (
                    <div className="flex items-center gap-2 text-slate-600">
                      <Calendar className="h-4 w-4 text-slate-400" />
                      <span>
                        Ends: <strong className="text-slate-900">{project.endDate}</strong>
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <CreditCard className="h-4 w-4 text-indigo-600" />
                  Manual Payment Instructions
                </div>

                <dl className="mt-4 space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Bank / Payment Provider</dt>
                    <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-900">
                      <Building2 className="h-3.5 w-3.5 text-slate-400" />
                      {project.bankName || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Account Name</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {project.accountName || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Account Number</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                      {project.accountNumber || '—'}
                    </dd>
                  </div>
                  {project.paymentReferenceInstructions ? (
                    <div>
                      <dt className="text-xs text-slate-500">Reference Note</dt>
                      <dd className="mt-0.5 text-slate-700">
                        {project.paymentReferenceInstructions}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {project.paymentInstructions ? (
                  <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700">
                      <Info className="h-3.5 w-3.5" />
                      Instructions
                    </div>
                    {project.paymentInstructions}
                  </div>
                ) : null}
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
};
