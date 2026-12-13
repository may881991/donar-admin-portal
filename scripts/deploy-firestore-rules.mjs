#!/usr/bin/env node
/**
 * Deploys local firestore.rules directly to Firebase using GOOGLE_APPLICATION_CREDENTIALS
 * (no interactive `firebase login` required).
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json npm run deploy:rules
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let admin;
try {
  admin = require('firebase-admin');
} catch {
  admin = require('../functions/node_modules/firebase-admin');
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const firestoreRulesPath = resolve(__dirname, '..', 'firestore.rules');
const storageRulesPath = resolve(__dirname, '..', 'storage.rules');
const firestoreSource = readFileSync(firestoreRulesPath, 'utf8');
const storageSource = readFileSync(storageRulesPath, 'utf8');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
}

async function run() {
  console.log(`Deploying ${firestoreRulesPath} via Firebase Admin SDK...`);
  const fsRuleset = await admin
    .securityRules()
    .releaseFirestoreRulesetFromSource(firestoreSource);
  console.log(`Success! Released Firestore ruleset: ${fsRuleset.name}`);

  const bucket =
    process.env.FIREBASE_STORAGE_BUCKET ||
    'the-ultimate-yoga-studio.firebasestorage.app';
  try {
    console.log(`Deploying ${storageRulesPath} to bucket ${bucket}...`);
    const stRuleset = await admin
      .securityRules()
      .releaseStorageRulesetFromSource(storageSource, bucket);
    console.log(`Success! Released Storage ruleset: ${stRuleset.name}`);
  } catch (err) {
    console.error(
      `\nCould not release Storage rules for "${bucket}": ${err?.message || err}`
    );
    console.error(
      'Make sure Firebase Storage is enabled in Firebase Console → Build → Storage → Get started.'
    );
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Failed to deploy Firestore rules:', err?.message || err);
  process.exit(1);
});
