import React from 'react';

const STYLES: Record<string, string> = {
  published: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  verified: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  draft: 'bg-slate-100 text-slate-700 ring-slate-600/20',
  paused: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  pending: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  completed: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  archived: 'bg-slate-100 text-slate-500 ring-slate-500/20',
  cancelled: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  suspended: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  disabled: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  rejected: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  super_admin: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  SUPER_ADMIN: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  admin: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  ADMIN: 'bg-sky-50 text-sky-700 ring-sky-600/20',
};

const LABELS: Record<string, string> = {
  published: 'Published',
  active: 'Active',
  verified: 'Verified',
  approved: 'Approved',
  draft: 'Draft',
  paused: 'Paused',
  pending: 'Pending',
  completed: 'Completed',
  archived: 'Archived',
  cancelled: 'Cancelled',
  suspended: 'Suspended',
  disabled: 'Disabled',
  rejected: 'Rejected',
  monthly: 'Monthly',
  one_time: 'One-time',
  super_admin: 'Super Admin',
  SUPER_ADMIN: 'Super Admin',
  admin: 'Admin',
  ADMIN: 'Admin',
};

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({
  status,
  className = '',
}) => {
  const colorClass =
    STYLES[status] || 'bg-slate-100 text-slate-700 ring-slate-600/20';
  const label = LABELS[status] || status;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${colorClass} ${className}`}
    >
      {label}
    </span>
  );
};
