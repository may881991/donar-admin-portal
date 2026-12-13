'use client';

import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { slugify } from '@/lib/format';
import {
  createProject,
  deleteProjectImageIfExists,
  updateProject,
  uploadProjectImage,
} from '@/services/adminApi';
import type {
  ContributionFrequency,
  DonationProject,
  ProjectFormValues,
  ProjectStatus,
} from '@/types/models';

interface ProjectFormModalProps {
  open: boolean;
  onClose: () => void;
  editingProject: DonationProject | null;
  actorUid: string;
  initialPreset?: Partial<ProjectFormValues> | null;
}

const CATEGORIES = [
  'Community Support',
  'Education',
  'Healthcare',
  'Emergency Relief',
  'Infrastructure',
  'General',
];

function buildDefaultValues(
  project?: DonationProject | null,
  preset?: Partial<ProjectFormValues> | null
): ProjectFormValues {
  if (project) {
    return {
      name: project.name,
      slug: project.slug,
      shortDescription: project.shortDescription,
      fullDescription: project.fullDescription || '',
      objectives: project.objectives?.length ? project.objectives : [''],
      imageUrl: project.imageUrl || '',
      imagePath: project.imagePath || '',
      category: project.category || 'Community Support',
      contributionAmount: project.contributionAmount ?? 10000,
      currency: project.currency || 'MMK',
      contributionFrequency: project.contributionFrequency || 'monthly',
      paymentInstructions: project.paymentInstructions || '',
      bankName: project.bankName || '',
      accountName: project.accountName || '',
      accountNumber: project.accountNumber || '',
      paymentReferenceInstructions: project.paymentReferenceInstructions || '',
      status: project.status || 'draft',
      published: Boolean(project.published),
      startDate: project.startDate || new Date().toISOString().slice(0, 10),
      endDate: project.endDate || null,
    };
  }

  return {
    name: preset?.name || '',
    slug: preset?.slug || '',
    shortDescription: preset?.shortDescription || '',
    fullDescription: preset?.fullDescription || '',
    objectives: preset?.objectives?.length ? preset.objectives : [''],
    imageUrl: preset?.imageUrl || '',
    imagePath: preset?.imagePath || '',
    category: preset?.category || 'Community Support',
    contributionAmount: preset?.contributionAmount ?? 10000,
    currency: preset?.currency || 'MMK',
    contributionFrequency: preset?.contributionFrequency || 'monthly',
    paymentInstructions: preset?.paymentInstructions || '',
    bankName: preset?.bankName || '',
    accountName: preset?.accountName || '',
    accountNumber: preset?.accountNumber || '',
    paymentReferenceInstructions: preset?.paymentReferenceInstructions || '',
    status: preset?.status || 'draft',
    published: preset?.published ?? false,
    startDate: preset?.startDate || new Date().toISOString().slice(0, 10),
    endDate: preset?.endDate ?? null,
  };
}

export const ProjectFormModal: React.FC<ProjectFormModalProps> = ({
  open,
  onClose,
  editingProject,
  actorUid,
  initialPreset,
}) => {
  const [form, setForm] = useState<ProjectFormValues>(() =>
    buildDefaultValues(editingProject, initialPreset)
  );
  const [slugTouched, setSlugTouched] = useState(Boolean(editingProject));
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const defaults = buildDefaultValues(editingProject, initialPreset);
      setForm(defaults);
      setSlugTouched(Boolean(editingProject || initialPreset?.slug));
      setImageFile(null);
      setImagePreview(defaults.imageUrl);
      setError(null);
    }
  }, [open, editingProject, initialPreset]);

  const handleNameChange = (name: string) => {
    setForm((prev) => ({
      ...prev,
      name,
      slug: slugTouched ? prev.slug : slugify(name),
    }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image size must be 5 MB or smaller.');
      return;
    }
    setError(null);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const updateObjective = (index: number, value: string) => {
    setForm((prev) => {
      const next = [...prev.objectives];
      next[index] = value;
      return { ...prev, objectives: next };
    });
  };

  const addObjective = () => {
    setForm((prev) => ({ ...prev, objectives: [...prev.objectives, ''] }));
  };

  const removeObjective = (index: number) => {
    setForm((prev) => ({
      ...prev,
      objectives: prev.objectives.filter((_, i) => i !== index),
    }));
  };

  const validate = (): string | null => {
    if (!form.name.trim()) return 'Project name is required.';
    if (!form.slug.trim()) return 'Project slug is required.';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
      return 'Project slug must use lowercase letters, numbers, and hyphens only (e.g., one-thousand-path).';
    }
    if (!form.shortDescription.trim()) return 'Short description is required.';
    if (!form.category.trim()) return 'Project category is required.';
    if (!Number.isFinite(form.contributionAmount) || form.contributionAmount <= 0) {
      return 'Contribution amount must be greater than 0.';
    }
    if (!form.currency.trim()) return 'Currency is required.';
    if (
      form.published &&
      (form.status === 'active' || form.status === 'published')
    ) {
      if (!form.bankName.trim() || !form.accountName.trim() || !form.accountNumber.trim()) {
        return 'Bank Name, Account Name, and Account Number are required before publishing a project.';
      }
    }
    if (form.endDate && form.startDate && form.endDate < form.startDate) {
      return 'End date cannot be earlier than start date.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const cleanedObjectives = form.objectives
        .map((o) => o.trim())
        .filter(Boolean);

      const normalizedValues: ProjectFormValues = {
        ...form,
        name: form.name.trim(),
        slug: form.slug.trim().toLowerCase(),
        shortDescription: form.shortDescription.trim(),
        fullDescription: form.fullDescription.trim(),
        objectives: cleanedObjectives,
        category: form.category.trim(),
        contributionAmount: Number(form.contributionAmount),
        currency: form.currency.trim().toUpperCase(),
        paymentInstructions: form.paymentInstructions.trim(),
        bankName: form.bankName.trim(),
        accountName: form.accountName.trim(),
        accountNumber: form.accountNumber.trim(),
        paymentReferenceInstructions: form.paymentReferenceInstructions.trim(),
        published:
          form.status === 'active' || form.status === 'published'
            ? form.published
            : false,
        endDate: form.endDate?.trim() ? form.endDate.trim() : null,
      };

      if (editingProject) {
        let imageUrl = normalizedValues.imageUrl;
        let imagePath = normalizedValues.imagePath;
        if (imageFile) {
          const uploaded = await uploadProjectImage(editingProject.id, imageFile);
          if (editingProject.imagePath && editingProject.imagePath !== uploaded.imagePath) {
            await deleteProjectImageIfExists(editingProject.imagePath);
          }
          imageUrl = uploaded.imageUrl;
          imagePath = uploaded.imagePath;
        }
        await updateProject(
          editingProject.id,
          { ...normalizedValues, imageUrl, imagePath },
          actorUid,
          Boolean(editingProject.published)
        );
      } else {
        const tempId = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
        let imageUrl = normalizedValues.imageUrl;
        let imagePath = normalizedValues.imagePath;
        if (imageFile) {
          const uploaded = await uploadProjectImage(tempId, imageFile);
          imageUrl = uploaded.imageUrl;
          imagePath = uploaded.imagePath;
        }
        await createProject(
          { ...normalizedValues, imageUrl, imagePath },
          actorUid
        );
      }

      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingProject ? 'Edit Donation Project' : 'Create Donation Project'}
      subtitle="Configure general information, manual payment instructions, and publication visibility."
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-8">
        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        {/* Section 1: General Information */}
        <div className="space-y-4">
          <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold uppercase tracking-wider text-slate-600">
            1. General Information
          </h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Project Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="၁ သောင်းလမ်း (One Thousand Path)"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Project Slug *
              </label>
              <input
                type="text"
                required
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setForm((prev) => ({
                    ...prev,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                  }));
                }}
                placeholder="one-thousand-path"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <p className="mt-1 text-xs text-slate-400">
                URL path: /projects/{form.slug || 'your-slug'}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Project Category *
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, category: e.target.value }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Project Image
              </label>
              <div className="mt-1 flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-4 w-4" />
                  {imageFile ? 'Change Image' : 'Upload Image'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                {imagePreview ? (
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="h-10 w-16 rounded-lg border border-slate-200 object-cover"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Max 5 MB</span>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Short Description *
            </label>
            <textarea
              required
              rows={2}
              value={form.shortDescription}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, shortDescription: e.target.value }))
              }
              placeholder="Brief summary displayed on project cards and listings..."
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Full Description
            </label>
            <textarea
              rows={4}
              value={form.fullDescription}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, fullDescription: e.target.value }))
              }
              placeholder="Detailed background, impact goals, and community scope..."
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-slate-700">
                Project Objectives
              </label>
              <button
                type="button"
                onClick={addObjective}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Objective
              </button>
            </div>
            <div className="mt-2 space-y-2">
              {form.objectives.map((obj, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={obj}
                    onChange={(e) => updateObjective(idx, e.target.value)}
                    placeholder={`Objective ${idx + 1}`}
                    className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  {form.objectives.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeObjective(idx)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove objective"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Section 2: Donation Configuration */}
        <div className="space-y-4">
          <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold uppercase tracking-wider text-slate-600">
            2. Donation Configuration
          </h3>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Contribution Amount *
              </label>
              <input
                type="number"
                required
                min={1}
                step="any"
                value={form.contributionAmount}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    contributionAmount: Number(e.target.value),
                  }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Currency *
              </label>
              <input
                type="text"
                required
                value={form.currency}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, currency: e.target.value }))
                }
                placeholder="MMK"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Contribution Frequency *
              </label>
              <select
                value={form.contributionFrequency}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    contributionFrequency: e.target
                      .value as ContributionFrequency,
                  }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="monthly">Monthly</option>
                <option value="one_time">One-time</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Bank Name
              </label>
              <input
                type="text"
                value={form.bankName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bankName: e.target.value }))
                }
                placeholder="KBZPay / CB Bank / AYA"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Account Name
              </label>
              <input
                type="text"
                value={form.accountName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, accountName: e.target.value }))
                }
                placeholder="The Ultimate Yoga Studio Community Fund"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Account Number
              </label>
              <input
                type="text"
                value={form.accountNumber}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    accountNumber: e.target.value,
                  }))
                }
                placeholder="09-XXXX-XXXX"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Payment Reference Instructions
            </label>
            <input
              type="text"
              value={form.paymentReferenceInstructions}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  paymentReferenceInstructions: e.target.value,
                }))
              }
              placeholder="Include your donor ID and payment month (e.g., NS-2026-12)"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Payment Instructions
            </label>
            <textarea
              rows={3}
              value={form.paymentInstructions}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  paymentInstructions: e.target.value,
                }))
              }
              placeholder="Step-by-step manual bank transfer instructions for donors..."
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {/* Section 3: Project Settings */}
        <div className="space-y-4">
          <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold uppercase tracking-wider text-slate-600">
            3. Project Settings
          </h3>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Project Status
              </label>
              <select
                value={form.status}
                onChange={(e) => {
                  const nextStatus = e.target.value as ProjectStatus;
                  setForm((prev) => ({
                    ...prev,
                    status: nextStatus,
                    published:
                      nextStatus === 'active' || nextStatus === 'published',
                  }));
                }}
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="published">Published</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Start Date
              </label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, startDate: e.target.value }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                End Date (Optional)
              </label>
              <input
                type="date"
                value={form.endDate || ''}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    endDate: e.target.value || null,
                  }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <input
              type="checkbox"
              checked={
                (form.status === 'active' || form.status === 'published') &&
                form.published
              }
              disabled={form.status !== 'active' && form.status !== 'published'}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, published: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
            />
            <span className="text-xs text-slate-600">
              <strong className="block text-sm text-slate-900">
                Public Website Visibility
              </strong>
              Only projects with status <strong>Published</strong> and Public
              Visibility enabled appear on the Public Website. Draft, paused,
              completed, and archived projects are automatically hidden from
              public access.
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-500 disabled:opacity-60"
          >
            {saving
              ? 'Saving…'
              : editingProject
                ? 'Save Changes'
                : 'Create Project'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
