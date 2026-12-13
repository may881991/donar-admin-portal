'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  LogOut,
  Mail,
  UserPlus,
} from 'lucide-react';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase';
import { COLLECTIONS } from '@/lib/collections';

interface RegisteredDonorSummary {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  isExisting: boolean;
}

const GoogleIcon: React.FC = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

export const DonorRegisterPage: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<RegisteredDonorSummary | null>(
    null
  );

  const handleGoogleSignUp = async () => {
    setError(null);
    setSubmittingGoogle(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      const user = credential.user;

      const donorRef = doc(db, COLLECTIONS.DONERS, user.uid);
      const existingSnap = await getDoc(donorRef);

      if (existingSnap.exists()) {
        const data = existingSnap.data();
        setRegistered({
          uid: user.uid,
          fullName: String(data.fullName || user.displayName || 'Donor'),
          email: String(data.email || user.email || ''),
          phone: String(data.phone || ''),
          isExisting: true,
        });
      } else {
        const resolvedName = (
          user.displayName ||
          user.email?.split('@')[0] ||
          'Donor'
        ).trim();
        const resolvedEmail = (user.email || '').trim().toLowerCase();
        const resolvedPhone = (user.phoneNumber || '').trim();

        await setDoc(donorRef, {
          fullName: resolvedName,
          email: resolvedEmail,
          phone: resolvedPhone,
          role: 'donor',
          accountStatus: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setRegistered({
          uid: user.uid,
          fullName: resolvedName,
          email: resolvedEmail,
          phone: resolvedPhone,
          isExisting: false,
        });
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Google sign-in failed. Please try again.';
      setError(message);
    } finally {
      setSubmittingGoogle(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      setError('Full name is required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmittingEmail(true);
    try {
      let user;
      let recoveredExistingAuth = false;

      try {
        const credential = await createUserWithEmailAndPassword(
          auth,
          trimmedEmail,
          password
        );
        user = credential.user;
      } catch (authErr: unknown) {
        const code =
          typeof authErr === 'object' && authErr !== null && 'code' in authErr
            ? String((authErr as { code?: unknown }).code)
            : '';

        if (code === 'auth/email-already-in-use') {
          try {
            const existingCred = await signInWithEmailAndPassword(
              auth,
              trimmedEmail,
              password
            );
            user = existingCred.user;
            recoveredExistingAuth = true;
          } catch {
            throw new Error(
              'An account with this email already exists. Please use the same password to complete registration, or sign in with Google.'
            );
          }
        } else {
          throw authErr;
        }
      }

      if (!user.displayName && trimmedName) {
        await updateProfile(user, { displayName: trimmedName });
      }

      const donorRef = doc(db, COLLECTIONS.DONERS, user.uid);
      if (recoveredExistingAuth) {
        const existingSnap = await getDoc(donorRef);
        if (existingSnap.exists()) {
          const data = existingSnap.data();
          setRegistered({
            uid: user.uid,
            fullName: String(data.fullName || trimmedName),
            email: String(data.email || trimmedEmail),
            phone: String(data.phone || trimmedPhone),
            isExisting: true,
          });
          return;
        }
      }

      await setDoc(donorRef, {
        fullName: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        role: 'donor',
        accountStatus: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setRegistered({
        uid: user.uid,
        fullName: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        isExisting: false,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Registration failed. Please check your details and try again.';
      setError(message);
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setRegistered(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setPassword('');
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Compass className="h-6 w-6" />
          </div>
          <div>
            <span className="block text-base font-bold tracking-tight text-slate-900">
              The Ultimate Yoga Studio
            </span>
            <span className="block text-xs text-slate-500">
              Donor Registration
            </span>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          {registered ? (
            <div className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-xl font-bold text-slate-900">
                {registered.isExisting
                  ? 'Welcome back!'
                  : 'Donor Registration Complete'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {registered.isExisting
                  ? 'Your donor account is already registered with The Ultimate Yoga Studio.'
                  : 'Your private donor profile has been created in our system.'}
              </p>

              <dl className="mt-6 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Full Name</dt>
                  <dd className="font-semibold text-slate-900">
                    {registered.fullName}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-medium text-slate-900">
                    {registered.email}
                  </dd>
                </div>
                {registered.phone ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="font-medium text-slate-900">
                      {registered.phone}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div className="mt-6 flex flex-col gap-2.5">
                <Link
                  href="/"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
                >
                  Explore Donation Projects
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                <UserPlus className="h-4 w-4" />
                Join as a Donor
              </div>
              <h1 className="mt-2 text-2xl font-bold text-slate-900">
                Create Donor Account
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Choose Google Sign-In or register with your email and password.
                Your personal information remains strictly private.
              </p>

              {!isFirebaseConfigured ? (
                <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  Firebase is not configured yet. Add your{' '}
                  <code>NEXT_PUBLIC_FIREBASE_*</code> credentials in{' '}
                  <code>.env.local</code> first.
                </div>
              ) : null}

              {error ? (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {/* Option 1: Sign up with Google */}
              <div className="mt-6">
                <button
                  type="button"
                  onClick={handleGoogleSignUp}
                  disabled={
                    submittingGoogle || submittingEmail || !isFirebaseConfigured
                  }
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GoogleIcon />
                  {submittingGoogle
                    ? 'Connecting with Google…'
                    : 'Continue with Google'}
                </button>
              </div>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-3 text-slate-400">
                    Or register with email
                  </span>
                </div>
              </div>

              {/* Option 2: Email & Password Registration */}
              <form onSubmit={handleEmailRegister} className="space-y-4">
                <div>
                  <label
                    htmlFor="donor-name"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Full Name *
                  </label>
                  <input
                    id="donor-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ada Lovelace"
                    className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="donor-email"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Email Address *
                  </label>
                  <input
                    id="donor-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="donor-phone"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Phone Number (Optional)
                  </label>
                  <input
                    id="donor-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+95 9 ..."
                    className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="donor-password"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Password *
                  </label>
                  <input
                    id="donor-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    submittingEmail || submittingGoogle || !isFirebaseConfigured
                  }
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Mail className="h-4 w-4" />
                  {submittingEmail
                    ? 'Creating account…'
                    : 'Register with Email'}
                </button>
              </form>

              <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-indigo-600"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Public Website
                </Link>
                <Link
                  href="/admin/login"
                  className="font-medium text-slate-500 hover:text-indigo-600"
                >
                  Admin Sign In
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
