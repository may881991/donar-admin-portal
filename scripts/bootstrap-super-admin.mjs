#!/usr/bin/env node
/**
 * Trusted server-side bootstrap script to create or promote the initial super_admin.
 * Sets Firebase Auth custom claims (`role: 'super_admin'`, `adminActive: true`)
 * and creates both `adminProfiles/{uid}` and `admin/{uid}` in Firestore.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/your-firebase-adminsdk-key.json \
 *     node scripts/bootstrap-super-admin.mjs --email admin@gmail.com --name "Super Admin" --password 'admin123!'
 *
 * Or positional:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/your-firebase-adminsdk-key.json \
 *     node scripts/bootstrap-super-admin.mjs admin@gmail.com "Super Admin" 'admin123!'
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let admin;
try {
  admin = require('firebase-admin');
} catch {
  admin = require('../functions/node_modules/firebase-admin');
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let email = '';
  let displayName = '';
  let password = '';
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '--email' && args[i + 1]) {
      email = args[++i];
    } else if (token === '--name' && args[i + 1]) {
      displayName = args[++i];
    } else if (token === '--password' && args[i + 1]) {
      password = args[++i];
    } else {
      positional.push(token);
    }
  }

  if (!email && positional[0]) email = positional[0];
  if (!displayName && positional[1]) displayName = positional[1];
  if (!password && positional[2]) password = positional[2];

  return {
    email: email.trim().toLowerCase(),
    displayName: (displayName || 'Super Administrator').trim(),
    password: String(password || ''),
  };
}

const { email, displayName, password } = parseArgs(process.argv);

if (!email) {
  console.error(
    'Usage:\n  GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json \\\n    node scripts/bootstrap-super-admin.mjs --email admin@gmail.com --name "Super Admin" --password \'admin123!\''
  );
  process.exit(1);
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
}

async function run() {
  let user;
  try {
    user = await admin.auth().getUserByEmail(email);
    console.log(`Found existing Firebase Auth user: ${email} (uid: ${user.uid})`);
    if (password.length >= 6) {
      user = await admin.auth().updateUser(user.uid, {
        password,
        displayName: user.displayName || displayName,
        emailVerified: true,
      });
      console.log(`Updated password for existing Firebase Auth user: ${email}`);
    }
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      if (password.length < 6) {
        console.error(
          `User "${email}" does not exist in Firebase Auth yet.\nProvide a password (at least 6 characters) via --password to create it automatically.`
        );
        process.exit(1);
      }
      user = await admin.auth().createUser({
        email,
        password,
        displayName,
        emailVerified: true,
      });
      console.log(`Created new Firebase Auth user: ${email} (uid: ${user.uid})`);
    } else {
      throw err;
    }
  }

  await admin.auth().setCustomUserClaims(user.uid, {
    role: 'super_admin',
    adminActive: true,
  });

  const permissions = [
    'verify_payments',
    'manage_projects',
    'manage_doners',
    'manage_memberships',
    'manage_admins',
    'manage_settings',
  ];

  const batch = admin.firestore().batch();

  batch.set(
    admin.firestore().collection('adminProfiles').doc(user.uid),
    {
      uid: user.uid,
      email,
      displayName: user.displayName || displayName,
      role: 'super_admin',
      permissions,
      status: 'active',
      createdBy: 'bootstrap-script',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  batch.set(
    admin.firestore().collection('admin').doc(user.uid),
    {
      role: 'super_admin',
      permissions,
      status: 'active',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();

  console.log(`\nSuccess! Assigned super_admin role to ${email} (uid: ${user.uid}).`);
  console.log('You can now sign in at /admin/login.');
}

run().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
