'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';
import {
  normalizeAdminRole,
  type AdminProfile,
  type AdminRole,
} from '@/types/models';

interface AuthContextValue {
  user: User | null;
  adminProfile: AdminProfile | null;
  role: AdminRole | null;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  loading: boolean;
  authError: string | null;
  signInAdmin: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshClaims: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function fetchAdminProfileDoc(uid: string) {
  const profileDoc = await getDoc(doc(db, COLLECTIONS.ADMIN_PROFILES, uid));
  if (profileDoc.exists()) return profileDoc;
  const fallbackDoc = await getDoc(doc(db, COLLECTIONS.ADMIN, uid));
  return fallbackDoc.exists() ? fallbackDoc : null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const resolveAdminSession = useCallback(
    async (firebaseUser: User | null, forceRefresh = false) => {
      if (!firebaseUser) {
        setUser(null);
        setAdminProfile(null);
        setRole(null);
        setLoading(false);
        return;
      }

      try {
        const tokenResult = await firebaseUser.getIdTokenResult(forceRefresh);
        const claimRole = normalizeAdminRole(tokenResult.claims.role);
        const claimActive = tokenResult.claims.adminActive === true;

        if (!claimActive || !claimRole) {
          setUser(firebaseUser);
          setAdminProfile(null);
          setRole(null);
          setLoading(false);
          return;
        }

        const adminDoc = await fetchAdminProfileDoc(firebaseUser.uid);
        if (!adminDoc) {
          setUser(firebaseUser);
          setAdminProfile(null);
          setRole(null);
          setLoading(false);
          return;
        }

        const data = adminDoc.data() as Partial<AdminProfile>;
        if (data.status !== 'active') {
          setUser(firebaseUser);
          setAdminProfile(null);
          setRole(null);
          setLoading(false);
          return;
        }

        setUser(firebaseUser);
        setRole(claimRole);
        setAdminProfile({
          uid: firebaseUser.uid,
          email: data.email || firebaseUser.email || '',
          displayName: data.displayName || firebaseUser.displayName || 'Admin',
          role: claimRole,
          permissions: Array.isArray(data.permissions) ? data.permissions : [],
          status: data.status,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          createdBy: data.createdBy,
        });
        setAuthError(null);
      } catch (err) {
        console.error('Failed to resolve admin claims:', err);
        setAdminProfile(null);
        setRole(null);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setLoading(true);
      void resolveAdminSession(firebaseUser, false);
    });
    return () => unsubscribe();
  }, [resolveAdminSession]);

  const signInAdmin = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      const tokenResult = await credential.user.getIdTokenResult(true);
      const claimRole = normalizeAdminRole(tokenResult.claims.role);
      const claimActive = tokenResult.claims.adminActive === true;

      if (!claimActive || !claimRole) {
        await firebaseSignOut(auth);
        const msg =
          'Access denied. This account does not have active administrator privileges.';
        setAuthError(msg);
        throw new Error(msg);
      }

      const adminDoc = await fetchAdminProfileDoc(credential.user.uid);
      if (!adminDoc || adminDoc.data()?.status !== 'active') {
        await firebaseSignOut(auth);
        const msg = 'Administrator profile is inactive or not registered.';
        setAuthError(msg);
        throw new Error(msg);
      }

      await resolveAdminSession(credential.user, true);
    },
    [resolveAdminSession]
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setAdminProfile(null);
    setRole(null);
    setAuthError(null);
  }, []);

  const refreshClaims = useCallback(async () => {
    if (auth.currentUser) {
      await resolveAdminSession(auth.currentUser, true);
    }
  }, [resolveAdminSession]);

  const value: AuthContextValue = {
    user,
    adminProfile,
    role,
    isSuperAdmin: role === 'super_admin',
    isAdmin: role === 'super_admin' || role === 'admin',
    loading,
    authError,
    signInAdmin,
    signOut,
    refreshClaims,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
