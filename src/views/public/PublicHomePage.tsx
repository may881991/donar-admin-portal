'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowRight,
  Compass,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { formatCurrency, toMillis } from '@/lib/format';
import type { DonationProject } from '@/types/models';

export const PublicHomePage: React.FC = () => {
  const [projects, setProjects] = useState<DonationProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    // Strictly query ONLY published & active projects (enforced by Firestore Security Rules too)
    const q = query(
      collection(db, COLLECTIONS.PROJECTS),
      where('published', '==', true),
      where('status', 'in', ['active', 'published'])
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DonationProject, 'id'>) }))
          .sort((a, b) => toMillis(b.publishedAt || b.createdAt) - toMillis(a.publishedAt || a.createdAt));
        setProjects(items);
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error('Error loading published projects:', err);
        setError('Unable to load donation projects right now.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-slate-900">
                The Ultimate Yoga Studio
              </span>
              <span className="block text-xs text-slate-500">
                Donation Platform
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-3 sm:gap-4">
            <a
              href="#projects"
              className="text-sm font-medium text-slate-600 hover:text-indigo-600"
            >
              Projects
            </a>
            <Link
              href="/register"
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-500"
            >
              Register as Donor
            </Link>
            <Link
              href="/admin/login"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:border-indigo-300 hover:text-indigo-700"
            >
              Admin Portal
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              Transparent Community Giving
            </div>
            <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">
              Guiding collective generosity toward lasting impact.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-300">
              The Ultimate Yoga Studio connects community donors with verified initiatives—starting
              with <span className="font-semibold text-white">၁ သောင်းလမ်း (One Thousand Path)</span>—built
              on transparent monthly contributions and manual payment verification.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#projects"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-400"
              >
                Explore Active Projects
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Register as Donor
              </Link>
            </div>
          </div>

          <div className="mt-14 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <HeartHandshake className="h-5 w-5 text-indigo-300" />
              <h3 className="mt-3 text-sm font-semibold text-white">
                Accessible Monthly Giving
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Support initiatives with clear monthly or one-time contribution goals.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
              <h3 className="mt-3 text-sm font-semibold text-white">
                Verified & Private
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Every manual transfer is verified by authorized admins while keeping
                donor personal details strictly private.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <Users className="h-5 w-5 text-sky-300" />
              <h3 className="mt-3 text-sm font-semibold text-white">
                Multi-Project Community
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Discover published community initiatives tailored to education,
                healthcare, and local relief.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Published Projects */}
      <section id="projects" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Published Donation Projects
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Only active, published initiatives approved by The Ultimate Yoga
              Studio administrators appear here.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} open
          </span>
        </div>

        {!isFirebaseConfigured ? (
          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            <p className="font-semibold">Firebase configuration required</p>
            <p className="mt-1 text-amber-800">
              Add your existing Firebase project credentials in <code>.env.local</code>{' '}
              (see <code>.env.example</code>) to connect to live Firestore data.
            </p>
          </div>
        ) : loading ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
            {error}
          </div>
        ) : projects.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <Compass className="mx-auto h-10 w-10 text-slate-400" />
            <h3 className="mt-4 text-base font-semibold text-slate-900">
              No published projects yet
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Published initiatives will appear here as soon as administrators publish
              them from the Admin Portal.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <article
                key={project.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:shadow-md"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                  {project.imageUrl ? (
                    <img
                      src={project.imageUrl}
                      alt={project.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-50 to-slate-100 text-indigo-400">
                      <HeartHandshake className="h-12 w-12" />
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                      {project.category || 'Community'}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {project.contributionFrequency === 'monthly'
                        ? 'Monthly'
                        : 'One-time'}
                    </span>
                  </div>

                  <h3 className="mt-3 text-lg font-semibold text-slate-900">
                    {project.name}
                  </h3>
                  <p className="mt-2 line-clamp-3 flex-1 text-sm text-slate-600">
                    {project.shortDescription}
                  </p>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                    <div>
                      <span className="block text-xs text-slate-500">
                        Contribution
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {project.contributionAmount
                          ? formatCurrency(
                              project.contributionAmount,
                              project.currency || 'MMK'
                            )
                          : 'Flexible'}
                        {project.contributionAmount &&
                        project.contributionFrequency === 'monthly'
                          ? ' / mo'
                          : ''}
                      </span>
                    </div>
                    <Link
                      href={`/projects/${project.slug}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-600"
                    >
                      View Details
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} The Ultimate Yoga Studio. All rights reserved.</p>
          <p>Donor identities and payment proofs remain strictly private.</p>
        </div>
      </footer>
    </div>
  );
};
