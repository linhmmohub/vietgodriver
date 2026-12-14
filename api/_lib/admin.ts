import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { existsSync, readFileSync } from 'node:fs';

const DEFAULT_PROJECT = 'gen-lang-client-0066375107';
const DEFAULT_DB = 'ai-studio-qunlngphctix-2667f728-4790-41aa-aadc-7310fd7473fa';

let app: App | undefined;
let db: Firestore | undefined;

function getApp(): App {
  if (app) return app;
  const existing = getApps().find(a => a.name === 'vietgo-ops');
  if (existing) return (app = existing);
  const projectId = process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT;
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    // Chạy thử trên máy với Firebase Emulator: không cần khoá thật.
    app = initializeApp({ projectId }, 'vietgo-ops');
    return app;
  }
  // Trên Vercel: biến môi trường. Trên máy: file firebase-key.json cạnh package.json (không đưa lên git/Vercel).
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
    (existsSync('firebase-key.json') ? readFileSync('firebase-key.json', 'utf8') : '');
  if (!raw) throw new Error('Thiếu FIREBASE_SERVICE_ACCOUNT_JSON trong biến môi trường.');
  let sa: { project_id?: string; client_email?: string; private_key?: string };
  try { sa = JSON.parse(raw); } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON không phải JSON hợp lệ.'); }
  app = initializeApp({
    credential: cert({ projectId: sa.project_id || projectId, clientEmail: sa.client_email, privateKey: sa.private_key }),
    projectId: sa.project_id || projectId,
  }, 'vietgo-ops');
  return app;
}

export function adminDb(): Firestore {
  if (!db) db = getFirestore(getApp(), process.env.FIREBASE_DATABASE_ID || DEFAULT_DB);
  return db;
}

export const adminAuth = () => getAuth(getApp());
