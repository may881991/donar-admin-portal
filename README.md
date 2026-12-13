# The Ultimate Yoga Studio's Donation Admin Dashboard — Public Website & Admin Portal

Built with **Next.js (App Router) + React + TypeScript + Tailwind CSS + Firebase** (Authentication, Cloud Firestore, Storage, and Cloud Functions v2).

## Modules Included

- **Public Website** (`/` and `/projects/:slug`): Displays only published & publicly visible donation projects (`status == 'published'` and `isPublic == true`). Never exposes donor personal details.
- **Protected Admin Portal**:
  - `/admin/login` — Email/Password sign-in verifying Firebase Auth custom claims (`role`, `adminActive`) and active `admins/{uid}` record.
  - `/admin/dashboard` — Real-time KPIs, pending tasks, monthly donation summary, project performance, recent payments, and recent donors.
  - `/admin/projects` — Full project CRUD, image upload to Firebase Storage, `၁ သောင်းလမ်း (One Thousand Path)` starter template, and lifecycle controls (Draft / Published / Paused / Completed / Archived).
  - `/admin/donors` — Private donor directory, search/filter, profile drawer with joined projects & payment history, account activation/suspension, and CSV export.
  - `/admin/memberships` — Membership tracking across projects with server-enforced duplicate active membership prevention and status history preservation.
  - `/admin/payments` — Manual payment verification workflow with private screenshot viewer, amount comparison, approve/reject with mandatory rejection reason, and immutable audit logging.
  - `/admin/reports` — 6 report categories (Monthly, Project Contribution, Donor Participation, Pending, Verified, Rejected) with date/project/status/frequency filters and CSV export.
  - `/admin/settings` — Platform settings (`SUPER_ADMIN` editable) and live immutable Audit Log.
  - `/admin/users` — Admin account & role management (`SUPER_ADMIN` only).

## Setup with Your Existing Firebase Project

1. **Configure Firebase environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Fill in your existing Firebase Web App credentials (`NEXT_PUBLIC_FIREBASE_*`) in `.env.local` (never commit `.env.local` or service account keys).

2. **Link your Firebase project and deploy rules, indexes, and Cloud Functions**:
   ```bash
   npx firebase-tools@latest use --add
   npx firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage,functions
   ```

3. **Bootstrap the initial `SUPER_ADMIN` account** (trusted server-side process):
   Create your admin user in Firebase Console → Authentication → Users, then run:
   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
     node scripts/bootstrap-super-admin.mjs admin@yourdomain.com "Super Admin"
   ```
   Sign out and sign back in at `/admin/login` so the new custom claims take effect.

4. **Run locally**:
   ```bash
   npm run dev
   ```
