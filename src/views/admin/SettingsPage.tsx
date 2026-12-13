'use client';

import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { CheckCircle2, History, Lock, Save } from 'lucide-react';
import { db } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import { useAuth } from '@/contexts/AuthContext';
import { formatTimestamp } from '@/lib/format';
import { callSavePlatformSettings } from '@/services/adminApi';
import type { AuditLogEntry, PlatformSettings } from '@/types/models';

const DEFAULT_SETTINGS: Omit<PlatformSettings, 'updatedAt' | 'updatedBy'> = {
  organizationName: "The Ultimate Yoga Studio's Donation Admin Dashboard",
  defaultCurrency: 'MMK',
  supportEmail: '',
  supportPhone: '',
  defaultPaymentInstructions: '',
  requireRejectionReason: true,
};

export const SettingsPage: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const [form, setForm] = useState(DEFAULT_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, COLLECTIONS.SETTINGS, 'platform'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PlatformSettings>;
          setForm({
            organizationName:
              data.organizationName || DEFAULT_SETTINGS.organizationName,
            defaultCurrency:
              data.defaultCurrency || DEFAULT_SETTINGS.defaultCurrency,
            supportEmail: data.supportEmail || '',
            supportPhone: data.supportPhone || '',
            defaultPaymentInstructions: data.defaultPaymentInstructions || '',
            requireRejectionReason: data.requireRejectionReason !== false,
          });
        }
      }
    );

    const logsQuery = query(
      collection(db, COLLECTIONS.AUDIT_LOGS),
      orderBy('timestamp', 'desc'),
      limit(25)
    );
    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        setAuditLogs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AuditLogEntry, 'id'>),
          }))
        );
      },
      () => setAuditLogs([])
    );

    return () => {
      unsubSettings();
      unsubLogs();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await callSavePlatformSettings(form);
      setSavedNotice(true);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to save platform settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Platform Settings & Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Global donation defaults and immutable administrative activity history.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Settings Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              General Platform Configuration
            </h2>
            {!isSuperAdmin ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                <Lock className="h-3 w-3" />
                Super Admin only
              </span>
            ) : null}
          </div>

          {error ? (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          {savedNotice ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Settings saved and logged in audit trail.
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Organization Name
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={form.organizationName}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, organizationName: e.target.value }))
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Default Currency
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={form.defaultCurrency}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      defaultCurrency: e.target.value.toUpperCase(),
                    }))
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Support Email
                </label>
                <input
                  type="email"
                  disabled={!isSuperAdmin}
                  value={form.supportEmail}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, supportEmail: e.target.value }))
                  }
                  placeholder="support@ultimateyogastudio.org"
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Support Phone
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={form.supportPhone}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, supportPhone: e.target.value }))
                  }
                  placeholder="+95 9 ..."
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Default Payment Instructions Template
              </label>
              <textarea
                rows={3}
                disabled={!isSuperAdmin}
                value={form.defaultPaymentInstructions}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    defaultPaymentInstructions: e.target.value,
                  }))
                }
                placeholder="Shared guidance for manual monthly transfers..."
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                disabled={!isSuperAdmin}
                checked={form.requireRejectionReason}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    requireRejectionReason: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Require a written reason whenever rejecting a payment submission
            </label>

            {isSuperAdmin ? (
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving…' : 'Save Settings'}
                </button>
              </div>
            ) : null}
          </form>
        </section>

        {/* Immutable Audit Log */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Audit Log
            </h2>
            <History className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-4 max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
            {auditLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No audit log entries recorded yet.
              </p>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatTimestamp(log.timestamp, true)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {log.targetType} ·{' '}
                    <span className="font-mono text-[11px]">{log.targetId}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Actor: <span className="font-mono">{log.actorUid}</span>
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
