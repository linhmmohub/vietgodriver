// Sao lưu TOÀN BỘ Firestore ra file JSON trên máy (chỉ đọc, không sửa gì).
// Cách chạy: đặt FIREBASE_SERVICE_ACCOUNT_JSON trong .env rồi chạy SAO_LUU.bat
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { adminDb } from '../api/_lib/admin.ts';

const db = adminDb();
const out: Record<string, unknown> = {};
async function dump(ref: FirebaseFirestore.CollectionReference, into: Record<string, unknown>) {
  const snap = await ref.get();
  const docs: Record<string, unknown> = {};
  for (const d of snap.docs) {
    const sub = await d.ref.listCollections();
    const subs: Record<string, unknown> = {};
    for (const c of sub) await dump(c, subs);
    docs[d.id] = Object.keys(subs).length ? { ...d.data(), __subcollections: subs } : d.data();
  }
  into[ref.id] = docs;
  console.log(`  ${ref.path}: ${snap.size} bản ghi`);
}
for (const c of await db.listCollections()) await dump(c, out);
const dir = path.resolve('sao-luu'); fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `firestore-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log('Đã sao lưu vào', file);
