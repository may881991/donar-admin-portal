import type { Timestamp } from 'firebase/firestore';

export type AdminRole = 'super_admin' | 'admin';
export type AdminAccountStatus = 'active' | 'disabled';

export interface AdminProfile {
  uid: string;
  email?: string;
  displayName?: string;
  role: AdminRole;
  permissions: string[];
  status: AdminAccountStatus;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
  createdBy?: string | null;
}

export type ProjectStatus =
  | 'draft'
  | 'active'
  | 'published'
  | 'paused'
  | 'completed'
  | 'archived';

export type ContributionFrequency = 'monthly' | 'one_time';

export interface DonationProject {
  id: string;
  name: string;
  slug: string;
  shortDescription: string;
  fullDescription?: string;
  objectives?: string[];
  imageUrl?: string;
  imagePath?: string;
  category?: string;
  contributionAmount?: number;
  currency?: string;
  contributionFrequency?: ContributionFrequency;
  paymentInstructions?: string;
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  paymentReferenceInstructions?: string;
  status: ProjectStatus;
  published: boolean;
  startDate?: string; // YYYY-MM-DD
  endDate?: string | null;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
  publishedAt?: Timestamp | Date | null;
  createdBy?: string;
  updatedBy?: string;
}

export interface ProjectFormValues {
  name: string;
  slug: string;
  shortDescription: string;
  fullDescription: string;
  objectives: string[];
  imageUrl: string;
  imagePath: string;
  category: string;
  contributionAmount: number;
  currency: string;
  contributionFrequency: ContributionFrequency;
  paymentInstructions: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  paymentReferenceInstructions: string;
  status: ProjectStatus;
  published: boolean;
  startDate: string;
  endDate: string | null;
}

export type DonorAccountStatus = 'active' | 'suspended';

/** Matches `doners/{donorId}` collection */
export interface DonorRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'donor';
  accountStatus: DonorAccountStatus;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface DonorFormValues {
  fullName: string;
  email: string;
  phone: string;
  accountStatus: DonorAccountStatus;
}

export type MembershipStatus = 'active' | 'paused' | 'cancelled';

export interface MembershipHistoryEntry {
  status: MembershipStatus;
  changedAt: string;
  changedBy: string;
  reason?: string;
}

/** Matches `projectMemberships/{membershipId}` collection */
export interface ProjectMembership {
  id: string;
  donorId: string;
  projectId: string;
  status: MembershipStatus;
  joinedAt?: Timestamp | Date | null;
  lastPaymentMonth?: string | null;
  lastPaymentStatus?: PaymentStatus | null;
  statusHistory?: MembershipHistoryEntry[];
  updatedAt?: Timestamp | Date | null;
}

export type PaymentStatus = 'pending' | 'verified' | 'rejected';

export interface PaymentHistoryEntry {
  action: 'submitted' | 'verified' | 'rejected';
  status: PaymentStatus;
  actorUid: string;
  reason?: string | null;
  timestamp: string;
}

/** Matches `donationPayments/{paymentId}` collection */
export interface DonationPayment {
  id: string;
  paymentId: string;
  donorId: string;
  projectId: string;
  membershipId?: string | null;
  paymentMonth: string; // YYYY-MM
  amount: number;
  currency: string;
  paymentMethod: string;
  transactionReference: string;
  paymentDate?: Timestamp | Date | string | null;
  submittedAt?: Timestamp | Date | null;
  status: PaymentStatus;
  verifiedAt?: Timestamp | Date | null;
  verifiedBy?: string | null;
  rejectionReason?: string | null;
  proofStoragePath?: string;
  verificationHistory?: PaymentHistoryEntry[];
  updatedAt?: Timestamp | Date | null;
}

export type PaymentProofStatus = 'pending' | 'approved' | 'rejected';

/** Matches `paymentProofs/{proofId}` collection */
export interface PaymentProof {
  id: string;
  proofId: string;
  paymentId: string;
  donorId: string;
  storagePath: string;
  uploadedAt?: Timestamp | Date | null;
  status: PaymentProofStatus;
}

/** Matches `auditLogs/{logId}` collection */
export interface AuditLogEntry {
  id: string;
  logId: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  timestamp?: Timestamp | Date | null;
  details?: Record<string, unknown>;
}

export interface PlatformSettings {
  organizationName: string;
  defaultCurrency: string;
  supportEmail: string;
  supportPhone: string;
  defaultPaymentInstructions: string;
  requireRejectionReason: boolean;
  updatedAt?: Timestamp | Date | null;
  updatedBy?: string | null;
}

export function normalizeAdminRole(role?: unknown): AdminRole | null {
  if (typeof role !== 'string') return null;
  const normalized = role.trim().toLowerCase();
  if (normalized === 'super_admin') return 'super_admin';
  if (normalized === 'admin') return 'admin';
  return null;
}
