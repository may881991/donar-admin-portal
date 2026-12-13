import * as admin from 'firebase-admin';
import {
  CallableRequest,
  HttpsError,
  onCall,
} from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const auth = admin.auth();
const REGION = 'asia-southeast1';

type AdminRole = 'super_admin' | 'admin';
type MembershipStatus = 'active' | 'paused' | 'cancelled';

const DEFAULT_PERMISSIONS: Record<AdminRole, string[]> = {
  super_admin: [
    'verify_payments',
    'manage_projects',
    'manage_doners',
    'manage_memberships',
    'manage_admins',
    'manage_settings',
  ],
  admin: [
    'verify_payments',
    'manage_projects',
    'manage_doners',
    'manage_memberships',
  ],
};

function normalizeRole(value: unknown): AdminRole | null {
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  if (lower === 'super_admin') return 'super_admin';
  if (lower === 'admin') return 'admin';
  return null;
}

interface AuthenticatedAdmin {
  uid: string;
  email: string;
  role: AdminRole;
}

/**
 * Server-side authorization guard.
 * Verifies BOTH Firebase Auth custom claims AND active record in `adminProfiles/{uid}` (or `admin/{uid}`).
 */
async function requireAdmin(
  request: CallableRequest,
  allowedRoles: AdminRole[] = ['super_admin', 'admin']
): Promise<AuthenticatedAdmin> {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const { uid, token } = request.auth;
  const claimRole = normalizeRole(token.role);
  const claimActive = token.adminActive === true;

  if (!claimActive || !claimRole || !allowedRoles.includes(claimRole)) {
    throw new HttpsError(
      'permission-denied',
      'Insufficient administrative privileges.'
    );
  }

  let profileSnap = await db.collection('adminProfiles').doc(uid).get();
  if (!profileSnap.exists) {
    profileSnap = await db.collection('admin').doc(uid).get();
  }
  if (!profileSnap.exists) {
    throw new HttpsError('permission-denied', 'Administrator profile not found.');
  }

  const profileData = profileSnap.data()!;
  const docRole = normalizeRole(profileData.role);
  if (
    profileData.status !== 'active' ||
    !docRole ||
    !allowedRoles.includes(docRole)
  ) {
    throw new HttpsError(
      'permission-denied',
      'Administrator account is disabled or role does not match.'
    );
  }

  return {
    uid,
    email: String(token.email || profileData.email || ''),
    role: docRole,
  };
}

function writeAuditLog(
  tx: FirebaseFirestore.Transaction | null,
  entry: {
    actorUid: string;
    action: string;
    targetType: string;
    targetId: string;
    details: Record<string, unknown>;
  }
) {
  const logRef = db.collection('auditLogs').doc();
  const payload = {
    logId: logRef.id,
    actorUid: entry.actorUid,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    timestamp: admin.firestore.FieldValue.serverTimestamp(),
    details: entry.details,
  };
  if (tx) {
    tx.set(logRef, payload);
  } else {
    return logRef.set(payload);
  }
  return undefined;
}

/**
 * Verify a pending manual donation payment in `donationPayments/{paymentId}`.
 * Updates linked `paymentProofs` -> `approved`, updates `projectMemberships`, and logs in `auditLogs`.
 */
export const verifyPayment = onCall({ region: REGION }, async (request) => {
  const actor = await requireAdmin(request, ['super_admin', 'admin']);
  const paymentId = String(request.data?.paymentId || '').trim();
  const note = String(request.data?.note || '').trim();

  if (!paymentId) {
    throw new HttpsError('invalid-argument', 'paymentId is required.');
  }

  const paymentRef = db.collection('donationPayments').doc(paymentId);
  const proofsQuery = db
    .collection('paymentProofs')
    .where('paymentId', '==', paymentId);

  await db.runTransaction(async (tx) => {
    const paymentSnap = await tx.get(paymentRef);
    if (!paymentSnap.exists) {
      throw new HttpsError('not-found', 'Payment record not found.');
    }

    const payment = paymentSnap.data()!;
    if (payment.donorId === actor.uid) {
      throw new HttpsError(
        'permission-denied',
        'Administrators cannot verify their own donation payments.'
      );
    }

    if (payment.status !== 'pending') {
      throw new HttpsError(
        'failed-precondition',
        `Only pending payments can be verified. Current status: ${payment.status}.`
      );
    }

    const proofsSnap = await tx.get(proofsQuery);

    const nowIso = new Date().toISOString();
    const history = Array.isArray(payment.verificationHistory)
      ? [...payment.verificationHistory]
      : [];
    history.push({
      action: 'verified',
      status: 'verified',
      actorUid: actor.uid,
      reason: note || null,
      timestamp: nowIso,
    });

    tx.update(paymentRef, {
      status: 'verified',
      rejectionReason: null,
      verifiedBy: actor.uid,
      verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
      verificationHistory: history,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    for (const proofDoc of proofsSnap.docs) {
      tx.update(proofDoc.ref, { status: 'approved' });
    }

    if (payment.membershipId) {
      const membershipRef = db
        .collection('projectMemberships')
        .doc(String(payment.membershipId));
      const membershipSnap = await tx.get(membershipRef);
      if (membershipSnap.exists) {
        tx.update(membershipRef, {
          lastPaymentMonth: payment.paymentMonth || null,
          lastPaymentStatus: 'verified',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }

    writeAuditLog(tx, {
      actorUid: actor.uid,
      action: 'VERIFY_PAYMENT',
      targetType: 'donationPayment',
      targetId: paymentId,
      details: {
        donorId: payment.donorId,
        projectId: payment.projectId,
        paymentMonth: payment.paymentMonth,
        amount: payment.amount,
        currency: payment.currency || 'MMK',
        transactionReference: payment.transactionReference || '',
        notes: note || 'Manually verified payment proof.',
      },
    });
  });

  return { success: true, paymentId, status: 'verified' };
});

/**
 * Reject a pending manual donation payment in `donationPayments/{paymentId}`.
 * Requires a rejectionReason, updates linked `paymentProofs` -> `rejected`, updates membership, and logs audit.
 */
export const rejectPayment = onCall({ region: REGION }, async (request) => {
  const actor = await requireAdmin(request, ['super_admin', 'admin']);
  const paymentId = String(request.data?.paymentId || '').trim();
  const rejectionReason = String(request.data?.rejectionReason || '').trim();

  if (!paymentId) {
    throw new HttpsError('invalid-argument', 'paymentId is required.');
  }
  if (rejectionReason.length < 3) {
    throw new HttpsError(
      'invalid-argument',
      'A clear rejection reason (at least 3 characters) is required.'
    );
  }

  const paymentRef = db.collection('donationPayments').doc(paymentId);
  const proofsQuery = db
    .collection('paymentProofs')
    .where('paymentId', '==', paymentId);

  await db.runTransaction(async (tx) => {
    const paymentSnap = await tx.get(paymentRef);
    if (!paymentSnap.exists) {
      throw new HttpsError('not-found', 'Payment record not found.');
    }

    const payment = paymentSnap.data()!;
    if (payment.donorId === actor.uid) {
      throw new HttpsError(
        'permission-denied',
        'Administrators cannot review their own donation payments.'
      );
    }

    if (payment.status !== 'pending') {
      throw new HttpsError(
        'failed-precondition',
        `Only pending payments can be rejected. Current status: ${payment.status}.`
      );
    }

    const proofsSnap = await tx.get(proofsQuery);

    const nowIso = new Date().toISOString();
    const history = Array.isArray(payment.verificationHistory)
      ? [...payment.verificationHistory]
      : [];
    history.push({
      action: 'rejected',
      status: 'rejected',
      actorUid: actor.uid,
      reason: rejectionReason,
      timestamp: nowIso,
    });

    tx.update(paymentRef, {
      status: 'rejected',
      rejectionReason,
      verifiedBy: actor.uid,
      verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
      verificationHistory: history,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    for (const proofDoc of proofsSnap.docs) {
      tx.update(proofDoc.ref, { status: 'rejected' });
    }

    if (payment.membershipId) {
      const membershipRef = db
        .collection('projectMemberships')
        .doc(String(payment.membershipId));
      const membershipSnap = await tx.get(membershipRef);
      if (membershipSnap.exists) {
        tx.update(membershipRef, {
          lastPaymentMonth: payment.paymentMonth || null,
          lastPaymentStatus: 'rejected',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }

    writeAuditLog(tx, {
      actorUid: actor.uid,
      action: 'REJECT_PAYMENT',
      targetType: 'donationPayment',
      targetId: paymentId,
      details: {
        donorId: payment.donorId,
        projectId: payment.projectId,
        paymentMonth: payment.paymentMonth,
        amount: payment.amount,
        rejectionReason,
      },
    });
  });

  return { success: true, paymentId, status: 'rejected' };
});

/**
 * Activate or suspend a donor account in `doners/{donorId}`.
 */
export const updateDonorAccountStatus = onCall(
  { region: REGION },
  async (request) => {
    const actor = await requireAdmin(request, ['super_admin', 'admin']);
    const donorId = String(request.data?.donorId || '').trim();
    const accountStatus = String(request.data?.accountStatus || '').trim();
    const reason = String(request.data?.reason || '').trim();

    if (!donorId) {
      throw new HttpsError('invalid-argument', 'donorId is required.');
    }
    if (accountStatus !== 'active' && accountStatus !== 'suspended') {
      throw new HttpsError(
        'invalid-argument',
        'accountStatus must be "active" or "suspended".'
      );
    }

    const donorRef = db.collection('doners').doc(donorId);
    const donorSnap = await donorRef.get();
    if (!donorSnap.exists) {
      throw new HttpsError('not-found', 'Donor record not found.');
    }

    const donorData = donorSnap.data()!;

    try {
      await auth.updateUser(donorId, { disabled: accountStatus === 'suspended' });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code !== 'auth/user-not-found') {
        throw new HttpsError(
          'internal',
          'Failed to update Firebase Authentication state for donor.'
        );
      }
    }

    await db.runTransaction(async (tx) => {
      tx.update(donorRef, {
        accountStatus,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      writeAuditLog(tx, {
        actorUid: actor.uid,
        action:
          accountStatus === 'suspended' ? 'SUSPEND_DONOR' : 'ACTIVATE_DONOR',
        targetType: 'doner',
        targetId: donorId,
        details: {
          previousStatus: donorData.accountStatus || 'active',
          newStatus: accountStatus,
          reason: reason || null,
        },
      });
    });

    return { success: true, donorId, accountStatus };
  }
);

/**
 * Update a membership's status in `projectMemberships/{membershipId}`.
 * Prevents duplicate active memberships for the same (donorId, projectId).
 */
export const updateMembershipStatus = onCall(
  { region: REGION },
  async (request) => {
    const actor = await requireAdmin(request, ['super_admin', 'admin']);
    const membershipId = String(request.data?.membershipId || '').trim();
    const status = String(request.data?.status || '').trim() as MembershipStatus;
    const reason = String(request.data?.reason || '').trim();

    if (!membershipId) {
      throw new HttpsError('invalid-argument', 'membershipId is required.');
    }
    if (!['active', 'paused', 'cancelled'].includes(status)) {
      throw new HttpsError(
        'invalid-argument',
        'status must be "active", "paused", or "cancelled".'
      );
    }

    const membershipRef = db.collection('projectMemberships').doc(membershipId);

    await db.runTransaction(async (tx) => {
      const membershipSnap = await tx.get(membershipRef);
      if (!membershipSnap.exists) {
        throw new HttpsError('not-found', 'Membership record not found.');
      }

      const membership = membershipSnap.data()!;
      const lockId = `${membership.donorId}_${membership.projectId}`;
      const lockRef = db.collection('activeMembershipLocks').doc(lockId);
      const lockSnap = await tx.get(lockRef);

      if (status === 'active') {
        if (lockSnap.exists && lockSnap.data()?.membershipId !== membershipId) {
          throw new HttpsError(
            'already-exists',
            'This donor already has another active membership for this project.'
          );
        }
        tx.set(lockRef, {
          membershipId,
          donorId: membership.donorId,
          projectId: membership.projectId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } else if (
        lockSnap.exists &&
        lockSnap.data()?.membershipId === membershipId
      ) {
        tx.delete(lockRef);
      }

      const history = Array.isArray(membership.statusHistory)
        ? [...membership.statusHistory]
        : [];
      history.push({
        status,
        changedAt: new Date().toISOString(),
        changedBy: actor.email || actor.uid,
        ...(reason ? { reason } : {}),
      });

      tx.update(membershipRef, {
        status,
        statusHistory: history,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      writeAuditLog(tx, {
        actorUid: actor.uid,
        action: 'UPDATE_MEMBERSHIP_STATUS',
        targetType: 'projectMembership',
        targetId: membershipId,
        details: {
          donorId: membership.donorId,
          projectId: membership.projectId,
          previousStatus: membership.status,
          newStatus: status,
          reason: reason || null,
        },
      });
    });

    return { success: true, membershipId, status };
  }
);

/**
 * Create or promote an admin account (super_admin only).
 * Writes custom claims + `adminProfiles/{uid}` + `admin/{uid}`.
 */
export const createAdminUser = onCall({ region: REGION }, async (request) => {
  const actor = await requireAdmin(request, ['super_admin']);
  const email = String(request.data?.email || '')
    .trim()
    .toLowerCase();
  const displayName = String(request.data?.displayName || '').trim();
  const role = normalizeRole(request.data?.role) || 'admin';
  const password = String(request.data?.password || '');
  const permissions: string[] = Array.isArray(request.data?.permissions)
    ? request.data.permissions.map(String)
    : DEFAULT_PERMISSIONS[role];

  if (!email || !email.includes('@')) {
    throw new HttpsError('invalid-argument', 'A valid email is required.');
  }
  if (!displayName) {
    throw new HttpsError('invalid-argument', 'Display name is required.');
  }

  let userRecord: admin.auth.UserRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    if (displayName && userRecord.displayName !== displayName) {
      userRecord = await auth.updateUser(userRecord.uid, { displayName });
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/user-not-found') {
      if (password.length < 8) {
        throw new HttpsError(
          'invalid-argument',
          'Password of at least 8 characters is required for a new admin account.'
        );
      }
      userRecord = await auth.createUser({
        email,
        password,
        displayName,
        emailVerified: true,
      });
    } else {
      throw new HttpsError('internal', 'Failed to look up or create Auth user.');
    }
  }

  await auth.setCustomUserClaims(userRecord.uid, {
    role,
    adminActive: true,
  });

  const profileRef = db.collection('adminProfiles').doc(userRecord.uid);
  const adminRef = db.collection('admin').doc(userRecord.uid);

  await db.runTransaction(async (tx) => {
    const existing = await tx.get(profileRef);
    const createdAt = existing.exists
      ? existing.data()?.createdAt
      : admin.firestore.FieldValue.serverTimestamp();

    tx.set(
      profileRef,
      {
        uid: userRecord.uid,
        email,
        displayName,
        role,
        permissions,
        status: 'active',
        createdBy: existing.exists ? existing.data()?.createdBy : actor.uid,
        createdAt,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(
      adminRef,
      {
        role,
        permissions,
        status: 'active',
        createdAt,
      },
      { merge: true }
    );

    writeAuditLog(tx, {
      actorUid: actor.uid,
      action: 'CREATE_ADMIN_PROFILE',
      targetType: 'adminProfile',
      targetId: userRecord.uid,
      details: { email, displayName, role, permissions },
    });
  });

  return { success: true, uid: userRecord.uid, email, role };
});

/**
 * Update an admin's role, permissions, or status (super_admin only).
 */
export const updateAdminAccount = onCall(
  { region: REGION },
  async (request) => {
    const actor = await requireAdmin(request, ['super_admin']);
    const targetUid = String(request.data?.uid || '').trim();
    const role = request.data?.role ? normalizeRole(request.data.role) : null;
    const status = request.data?.status as 'active' | 'disabled' | undefined;
    const permissions = Array.isArray(request.data?.permissions)
      ? request.data.permissions.map(String)
      : undefined;

    if (!targetUid) {
      throw new HttpsError('invalid-argument', 'uid is required.');
    }
    if (request.data?.role && !role) {
      throw new HttpsError('invalid-argument', 'Invalid role.');
    }
    if (status && status !== 'active' && status !== 'disabled') {
      throw new HttpsError('invalid-argument', 'Invalid status.');
    }

    const profileRef = db.collection('adminProfiles').doc(targetUid);
    const adminRef = db.collection('admin').doc(targetUid);
    const targetSnap = await profileRef.get();
    if (!targetSnap.exists) {
      throw new HttpsError('not-found', 'Target admin profile not found.');
    }

    const current = targetSnap.data()!;
    const currentRole = normalizeRole(current.role) || 'admin';
    const nextRole: AdminRole = role || currentRole;
    const nextStatus: 'active' | 'disabled' =
      status || (current.status as 'active' | 'disabled');
    const nextPermissions =
      permissions || current.permissions || DEFAULT_PERMISSIONS[nextRole];

    if (
      currentRole === 'super_admin' &&
      (nextRole !== 'super_admin' || nextStatus !== 'active')
    ) {
      const superAdminsSnap = await db
        .collection('adminProfiles')
        .where('status', '==', 'active')
        .get();
      const remaining = superAdminsSnap.docs.filter(
        (d) =>
          d.id !== targetUid && normalizeRole(d.data()?.role) === 'super_admin'
      );
      if (remaining.length === 0) {
        throw new HttpsError(
          'failed-precondition',
          'Cannot demote or disable the last active super_admin.'
        );
      }
    }

    await auth.setCustomUserClaims(targetUid, {
      role: nextRole,
      adminActive: nextStatus === 'active',
    });
    await auth.updateUser(targetUid, { disabled: nextStatus === 'disabled' });
    if (nextStatus === 'disabled') {
      await auth.revokeRefreshTokens(targetUid);
    }

    await db.runTransaction(async (tx) => {
      tx.update(profileRef, {
        role: nextRole,
        status: nextStatus,
        permissions: nextPermissions,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      tx.set(
        adminRef,
        {
          role: nextRole,
          status: nextStatus,
          permissions: nextPermissions,
        },
        { merge: true }
      );

      writeAuditLog(tx, {
        actorUid: actor.uid,
        action: 'UPDATE_ADMIN_PROFILE',
        targetType: 'adminProfile',
        targetId: targetUid,
        details: {
          previousRole: currentRole,
          newRole: nextRole,
          previousStatus: current.status,
          newStatus: nextStatus,
        },
      });
    });

    return { success: true, uid: targetUid, role: nextRole, status: nextStatus };
  }
);

/**
 * Update global platform settings (super_admin only).
 */
export const savePlatformSettings = onCall(
  { region: REGION },
  async (request) => {
    const actor = await requireAdmin(request, ['super_admin']);
    const data = request.data || {};

    const payload = {
      organizationName: String(
        data.organizationName ||
          "The Ultimate Yoga Studio's Donation Admin Dashboard"
      ).trim(),
      defaultCurrency: String(data.defaultCurrency || 'MMK').trim() || 'MMK',
      supportEmail: String(data.supportEmail || '').trim(),
      supportPhone: String(data.supportPhone || '').trim(),
      defaultPaymentInstructions: String(
        data.defaultPaymentInstructions || ''
      ).trim(),
      requireRejectionReason: data.requireRejectionReason !== false,
      updatedBy: actor.uid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    const settingsRef = db.collection('settings').doc('platform');
    await db.runTransaction(async (tx) => {
      tx.set(settingsRef, payload, { merge: true });
      writeAuditLog(tx, {
        actorUid: actor.uid,
        action: 'UPDATE_SETTINGS',
        targetType: 'settings',
        targetId: 'platform',
        details: {
          organizationName: payload.organizationName,
          defaultCurrency: payload.defaultCurrency,
        },
      });
    });

    return { success: true };
  }
);

/**
 * Automatic audit trail whenever a donation project is created, edited, or deleted.
 */
export const auditProjectChanges = onDocumentWritten(
  { document: 'projects/{projectId}', region: REGION },
  async (event) => {
    const projectId = event.params.projectId;
    const before = event.data?.before.data();
    const after = event.data?.after.data();

    let action = 'UPDATE_PROJECT';
    if (!before && after) {
      action = 'CREATE_PROJECT';
    } else if (before && !after) {
      action = 'DELETE_PROJECT';
    } else if (before && after && before.published !== after.published) {
      action = after.published ? 'PUBLISH_PROJECT' : 'UNPUBLISH_PROJECT';
    }

    const actorUid = String(after?.updatedBy || before?.updatedBy || 'system');
    const logRef = db.collection('auditLogs').doc();
    await logRef.set({
      logId: logRef.id,
      actorUid,
      action,
      targetType: 'project',
      targetId: projectId,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      details: {
        name: after?.name || before?.name || '',
        previousStatus: before?.status || null,
        newStatus: after?.status || null,
        published: after?.published ?? null,
      },
    });
  }
);
