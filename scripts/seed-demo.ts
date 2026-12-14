// Dữ liệu mẫu CHỈ cho Firebase Emulator (không bao giờ chạy với dữ liệu thật).
import { adminDb } from '../api/_lib/admin.ts';
import { syncBotRecords, recordHeartbeat } from '../api/_lib/core.ts';
import { vnToday } from '../shared/model.ts';

if (!process.env.FIRESTORE_EMULATOR_HOST) { console.error('Chỉ chạy với emulator.'); process.exit(1); }
const db = adminDb();
const today = vnToday();
const names = ['Nguyễn Văn An', 'Trần Minh Bảo', 'Lê Đức Cường', 'Phạm Quốc Dũng', 'Hoàng Văn Em', 'Vũ Đình Giang', 'Đỗ Mạnh Hùng', 'Bùi Xuân Khánh', 'Ngô Thanh Long', 'Đặng Văn Minh', 'Lý Quang Nam', 'Trịnh Văn Phúc', 'Mai Đức Quân', 'Hồ Sỹ Tâm'];
const drivers = names.map((name, i) => ({
  id: 'demo' + i, code: 'TX-' + String(101 + i).padStart(3, '0'), name, phone: '09' + String(12345670 + i * 1111).padStart(8, '0'),
  licensePlate: `36B${(i % 9) + 1}-${String(40000 + i * 371)}`, joinDate: '2026-10-0' + ((i % 9) + 1), workingType: i % 4 === 3 ? 'parttime' : 'fulltime',
  approvalStatus: i === 13 ? 'pending' : 'approved', shirtQuantity: i % 5 === 2 ? 0 : 2, shirtSize: 'L', helmetQuantity: 1, boxQuantity: i % 6 === 4 ? 0 : 1,
  uniformFeeRequired: 500000, uniformFeePaid: i % 4 === 1 ? 300000 : 500000, isRevoked: i === 12, refundAmount: i === 12 ? 300000 : 0, updatedAt: new Date().toISOString(),
}));
for (const d of drivers) await db.collection('drivers').doc(d.id).set(d);
await db.collection('system_users').doc('usr-admin-root').set({ username: 'admin', displayName: 'Admin Tổng', role: 'super_admin', passwordHash: Buffer.from('admin123').toString('base64'), isActive: true });
const t = ['06:12:03', '06:25:40', '06:41:10', '07:02:55', '07:30:12', '08:05:00', '08:44:31', '09:20:15', '10:02:00'];
const recs = drivers.slice(0, 10).map((d, i) => ({
  id: 'att-' + i, driverId: 'x', driverName: d.name, driverPhone: d.phone, date: today, checkInTime: t[i % t.length],
  status: i === 3 ? 'leave' : i === 5 ? 'completed' : i >= 7 ? 'late' : 'on_time', lateMinutes: i >= 7 ? 20 + i : 0,
  dispatchRestricted: i >= 8, workHoursExpected: ['6h-14h', '7h-22h', '8h-20h'][i % 3], checkOutTime: i === 5 ? '13:30:00' : undefined,
  leaveReason: i === 3 ? 'Con ốm, xin nghỉ' : undefined, rawZaloMessage: i === 3 ? `nghi${d.phone.slice(-4)} con ốm` : `online${d.phone.slice(-4)} ${['6h-14h', '7h-22h', '8h-20h'][i % 3]}`,
  zaloSenderName: d.name,
}));
console.log(await syncBotRecords(db, recs as any));
await recordHeartbeat(db, { version: 'bot 2026.12', driversLoaded: 12, pendingQueue: 0, zaloConnected: true });
for (const [i, e] of [['Mua 40 áo đồng phục', 'buy_uniform', 4800000], ['Mua 20 mũ bảo hiểm', 'buy_helmet', 3000000], ['In logo thùng', 'print_logo', 900000]].entries())
  await db.collection('expenses').doc('e' + i).set({ id: 'e' + i, title: e[0], category: e[1], amount: e[2], date: today.slice(0, 8) + '0' + (i + 2), recipient: 'Xưởng may Tĩnh Gia', createdAt: new Date().toISOString() });
console.log('Đã nạp dữ liệu mẫu.');
