import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { db, functions, storage } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import type {
  AdminRole,
  DonorAccountStatus,
  DonorFormValues,
  MembershipStatus,
  PlatformSettings,
  ProjectFormValues,
  ProjectStatus,
} from '@/types/models';

// ============================================================================
// Audit Log Helper (matches `auditLogs` schema)
// ============================================================================

export async function logAdminAction(params: {
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const logRef = doc(collection(db, COLLECTIONS.AUDIT_LOGS));
    await setDoc(logRef, {
      logId: logRef.id,
      actorUid: params.actorUid,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      timestamp: serverTimestamp(),
      details: params.details || {},
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

// ============================================================================
// Storage Helpers
// ============================================================================

export async function uploadProjectImage(
  projectId: string,
  file: File
): Promise<{ imageUrl: string; imagePath: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files are allowed.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Project image must be 5 MB or smaller.');
  }
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const imagePath = `projects/${projectId}/images/${safeName}`;
  const storageRef = ref(storage, imagePath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  const imageUrl = await getDownloadURL(storageRef);
  return { imageUrl, imagePath };
}

export async function deleteProjectImageIfExists(imagePath?: string): Promise<void> {
  if (!imagePath) return;
  try {
    await deleteObject(ref(storage, imagePath));
  } catch {
    // Ignore missing object errors
  }
}

export async function uploadPaymentProof(
  donorId: string,
  paymentId: string,
  file: File
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Payment proof must be an image file.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Payment proof image must be 10 MB or smaller.');
  }
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storagePath = `payment-proofs/${donorId}/${paymentId}/${safeName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return storagePath;
}

export async function getPrivatePaymentScreenshotUrl(
  proofStoragePath: string
): Promise<string> {
  if (!proofStoragePath) {
    throw new Error('No payment proof path is attached to this payment.');
  }
  const storageRef = ref(storage, proofStoragePath);
  return getDownloadURL(storageRef);
}

// ============================================================================
// Projects CRUD (`projects`)
// ============================================================================

export async function ensureUniqueProjectSlug(
  slug: string,
  excludeProjectId?: string
): Promise<boolean> {
  const q = query(
    collection(db, COLLECTIONS.PROJECTS),
    where('slug', '==', slug)
  );
  const snap = await getDocs(q);
  return snap.docs.every((d) => d.id === excludeProjectId);
}

export async function createProject(
  values: ProjectFormValues,
  actorUid: string
): Promise<string> {
  const isUnique = await ensureUniqueProjectSlug(values.slug);
  if (!isUnique) {
    throw new Error(`Project slug "${values.slug}" is already in use.`);
  }

  const isPublished =
    values.published &&
    (values.status === 'active' || values.status === 'published');

  const docRef = await addDoc(collection(db, COLLECTIONS.PROJECTS), {
    ...values,
    published: isPublished,
    publishedAt: isPublished ? serverTimestamp() : null,
    createdBy: actorUid,
    updatedBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateProject(
  projectId: string,
  values: ProjectFormValues,
  actorUid: string,
  wasPublished: boolean
): Promise<void> {
  const isUnique = await ensureUniqueProjectSlug(values.slug, projectId);
  if (!isUnique) {
    throw new Error(`Project slug "${values.slug}" is already in use.`);
  }

  const isPublished =
    values.published &&
    (values.status === 'active' || values.status === 'published');

  const payload: Record<string, unknown> = {
    ...values,
    published: isPublished,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };

  if (isPublished && !wasPublished) {
    payload.publishedAt = serverTimestamp();
  }

  await updateDoc(doc(db, COLLECTIONS.PROJECTS, projectId), payload);
}

export async function transitionProjectStatus(
  projectId: string,
  nextStatus: ProjectStatus,
  actorUid: string
): Promise<void> {
  const isPublished = nextStatus === 'active' || nextStatus === 'published';
  const payload: Record<string, unknown> = {
    status: nextStatus,
    published: isPublished,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };
  if (isPublished) {
    payload.publishedAt = serverTimestamp();
  }
  await updateDoc(doc(db, COLLECTIONS.PROJECTS, projectId), payload);
}

export async function deleteProject(
  projectId: string,
  actorUid: string
): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.PROJECTS, projectId));
  await logAdminAction({
    actorUid,
    action: 'DELETE_PROJECT',
    targetType: 'project',
    targetId: projectId,
  });
}

// ============================================================================
// Donors CRUD (`doners`)
// ============================================================================

export async function createDonor(
  values: DonorFormValues,
  actorUid: string
): Promise<string> {
  const docRef = await addDoc(collection(db, COLLECTIONS.DONERS), {
    fullName: values.fullName.trim(),
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim(),
    role: 'donor',
    accountStatus: values.accountStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await logAdminAction({
    actorUid,
    action: 'CREATE_DONOR',
    targetType: 'doner',
    targetId: docRef.id,
    details: { fullName: values.fullName.trim(), email: values.email.trim() },
  });
  return docRef.id;
}

export async function updateDonor(
  donorId: string,
  values: DonorFormValues,
  actorUid: string
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.DONERS, donorId), {
    fullName: values.fullName.trim(),
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim(),
    accountStatus: values.accountStatus,
    updatedAt: serverTimestamp(),
  });
  await logAdminAction({
    actorUid,
    action: 'UPDATE_DONOR',
    targetType: 'doner',
    targetId: donorId,
    details: { fullName: values.fullName.trim(), accountStatus: values.accountStatus },
  });
}

export async function deleteDonor(
  donorId: string,
  actorUid: string
): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.DONERS, donorId));
  await logAdminAction({
    actorUid,
    action: 'DELETE_DONOR',
    targetType: 'doner',
    targetId: donorId,
  });
}

// ============================================================================
// Project Memberships CRUD (`projectMemberships`)
// ============================================================================

export async function createMembership(
  params: {
    donorId: string;
    projectId: string;
    status: MembershipStatus;
  },
  actorUid: string
): Promise<string> {
  if (params.status === 'active') {
    const existingActive = await getDocs(
      query(
        collection(db, COLLECTIONS.PROJECT_MEMBERSHIPS),
        where('donorId', '==', params.donorId),
        where('projectId', '==', params.projectId),
        where('status', '==', 'active')
      )
    );
    if (!existingActive.empty) {
      throw new Error(
        'This donor already has an active membership for the selected project.'
      );
    }
  }

  const docRef = await addDoc(collection(db, COLLECTIONS.PROJECT_MEMBERSHIPS), {
    donorId: params.donorId,
    projectId: params.projectId,
    status: params.status,
    joinedAt: serverTimestamp(),
    statusHistory: [
      {
        status: params.status,
        changedAt: new Date().toISOString(),
        changedBy: actorUid,
        reason: 'Created by administrator',
      },
    ],
    updatedAt: serverTimestamp(),
  });

  await logAdminAction({
    actorUid,
    action: 'CREATE_MEMBERSHIP',
    targetType: 'projectMembership',
    targetId: docRef.id,
    details: {
      donorId: params.donorId,
      projectId: params.projectId,
      status: params.status,
    },
  });

  return docRef.id;
}

export async function deleteMembership(
  membershipId: string,
  actorUid: string
): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.PROJECT_MEMBERSHIPS, membershipId));
  await logAdminAction({
    actorUid,
    action: 'DELETE_MEMBERSHIP',
    targetType: 'projectMembership',
    targetId: membershipId,
  });
}

// ============================================================================
// Donation Payments & Proofs CRUD (`donationPayments` + `paymentProofs`)
// ============================================================================

export async function createManualPayment(
  params: {
    donorId: string;
    projectId: string;
    membershipId?: string | null;
    paymentMonth: string;
    amount: number;
    currency: string;
    paymentMethod: string;
    transactionReference: string;
    paymentDate: string; // YYYY-MM-DD
    proofFile?: File | null;
  },
  actorUid: string
): Promise<string> {
  // Prevent duplicate payment for the same donor, project, and paymentMonth
  const dupSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.DONATION_PAYMENTS),
      where('donorId', '==', params.donorId),
      where('projectId', '==', params.projectId),
      where('paymentMonth', '==', params.paymentMonth)
    )
  );
  const activeDuplicate = dupSnap.docs.find(
    (d) => d.data().status !== 'rejected'
  );
  if (activeDuplicate) {
    throw new Error(
      `A ${activeDuplicate.data().status} payment already exists for this donor, project, and month (${params.paymentMonth}).`
    );
  }

  const paymentRef = doc(collection(db, COLLECTIONS.DONATION_PAYMENTS));
  const paymentId = paymentRef.id;

  let proofStoragePath = '';
  if (params.proofFile) {
    proofStoragePath = await uploadPaymentProof(
      params.donorId,
      paymentId,
      params.proofFile
    );
  }

  const parsedDate = params.paymentDate
    ? Timestamp.fromDate(new Date(`${params.paymentDate}T00:00:00Z`))
    : serverTimestamp();

  await setDoc(paymentRef, {
    paymentId,
    donorId: params.donorId,
    projectId: params.projectId,
    membershipId: params.membershipId || null,
    paymentMonth: params.paymentMonth,
    amount: Number(params.amount),
    currency: params.currency.trim().toUpperCase(),
    paymentMethod: params.paymentMethod.trim() || 'bank_transfer',
    transactionReference: params.transactionReference.trim(),
    paymentDate: parsedDate,
    submittedAt: serverTimestamp(),
    status: 'pending',
    verifiedAt: null,
    verifiedBy: null,
    rejectionReason: null,
    proofStoragePath,
    verificationHistory: [
      {
        action: 'submitted',
        status: 'pending',
        actorUid,
        timestamp: new Date().toISOString(),
      },
    ],
    updatedAt: serverTimestamp(),
  });

  if (proofStoragePath) {
    const proofRef = doc(collection(db, COLLECTIONS.PAYMENT_PROOFS));
    await setDoc(proofRef, {
      proofId: proofRef.id,
      paymentId,
      donorId: params.donorId,
      storagePath: proofStoragePath,
      uploadedAt: serverTimestamp(),
      status: 'pending',
    });
  }

  await logAdminAction({
    actorUid,
    action: 'CREATE_PAYMENT',
    targetType: 'donationPayment',
    targetId: paymentId,
    details: {
      donorId: params.donorId,
      projectId: params.projectId,
      paymentMonth: params.paymentMonth,
      amount: params.amount,
      currency: params.currency,
    },
  });

  return paymentId;
}

// ============================================================================
// Privileged Server-Side Cloud Functions
// ============================================================================

export async function callVerifyPayment(payload: {
  paymentId: string;
  note?: string;
}) {
  const fn = httpsCallable<
    { paymentId: string; note?: string },
    { success: boolean; paymentId: string; status: string }
  >(functions, 'verifyPayment');
  const result = await fn(payload);
  return result.data;
}

export async function callRejectPayment(payload: {
  paymentId: string;
  rejectionReason: string;
}) {
  const fn = httpsCallable<
    { paymentId: string; rejectionReason: string },
    { success: boolean; paymentId: string; status: string }
  >(functions, 'rejectPayment');
  const result = await fn(payload);
  return result.data;
}

export async function callUpdateDonorAccountStatus(payload: {
  donorId: string;
  accountStatus: DonorAccountStatus;
  reason?: string;
}) {
  const fn = httpsCallable<
    { donorId: string; accountStatus: DonorAccountStatus; reason?: string },
    { success: boolean; donorId: string; accountStatus: DonorAccountStatus }
  >(functions, 'updateDonorAccountStatus');
  const result = await fn(payload);
  return result.data;
}

export async function callUpdateMembershipStatus(payload: {
  membershipId: string;
  status: MembershipStatus;
  reason?: string;
}) {
  const fn = httpsCallable<
    { membershipId: string; status: MembershipStatus; reason?: string },
    { success: boolean; membershipId: string; status: MembershipStatus }
  >(functions, 'updateMembershipStatus');
  const result = await fn(payload);
  return result.data;
}

export async function callCreateAdminUser(payload: {
  email: string;
  displayName: string;
  role: AdminRole;
  permissions?: string[];
  password?: string;
}) {
  const fn = httpsCallable<
    {
      email: string;
      displayName: string;
      role: AdminRole;
      permissions?: string[];
      password?: string;
    },
    { success: boolean; uid: string; email: string; role: AdminRole }
  >(functions, 'createAdminUser');
  const result = await fn(payload);
  return result.data;
}

export async function callUpdateAdminAccount(payload: {
  uid: string;
  role?: AdminRole;
  status?: 'active' | 'disabled';
  permissions?: string[];
}) {
  const fn = httpsCallable<
    {
      uid: string;
      role?: AdminRole;
      status?: 'active' | 'disabled';
      permissions?: string[];
    },
    { success: boolean; uid: string; role: AdminRole; status: string }
  >(functions, 'updateAdminAccount');
  const result = await fn(payload);
  return result.data;
}

export async function callSavePlatformSettings(
  payload: Omit<PlatformSettings, 'updatedAt' | 'updatedBy'>
) {
  const fn = httpsCallable<
    Omit<PlatformSettings, 'updatedAt' | 'updatedBy'>,
    { success: boolean }
  >(functions, 'savePlatformSettings');
  const result = await fn(payload);
  return result.data;
}
