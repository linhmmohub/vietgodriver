// Đưa lịch sử điểm danh cũ của bot (attendance_records.json) lên web.
// Mặc định chỉ XEM TRƯỚC. Thêm --ghi để ghi thật. Không ghi đè ngày đã có dữ liệu trên web.
import 'dotenv/config';
import fs from 'node:fs';
import { adminDb } from '../api/_lib/admin.ts';
import { loadDrivers } from '../api/_lib/core.ts';
import { COL, botRecordToAttendance, matchDriver, type BotRecord } from '../shared/model.ts';

const file = process.argv.find(a => a.endsWith('.json')) || '../attendance_records.json';
const write = process.argv.includes('--ghi');
const records: BotRecord[] = JSON.parse(fs.readFileSync(file, 'utf8'));
const db = adminDb();
const drivers = await loadDrivers(db);
const now = new Date().toISOString();
let ok = 0, exists = 0; const missing = new Map<string, number>();
for (const r of records) {
  const d = matchDriver(r, drivers);
  if (!d) { missing.set(r.driverName, (missing.get(r.driverName) || 0) + 1); continue; }
  const a = botRecordToAttendance(r, d, now, 'bot_legacy');
  const ref = db.collection(COL.attendance).doc(a.id);
  if ((await ref.get()).exists) { exists++; continue; }
  if (write) await ref.set({ ...a, botSyncedAt: now });
  ok++;
}
console.log(`${write ? 'Đã ghi' : 'Sẽ ghi'} ${ok} bản ghi. Bỏ qua ${exists} vì web đã có ngày đó.`);
if (missing.size) console.log('Không khớp được tài xế (bỏ qua):', [...missing].map(([n, c]) => `${n} (${c})`).join(', '));
if (!write) console.log('Đây là bản xem trước. Chạy lại với --ghi để ghi thật.');
