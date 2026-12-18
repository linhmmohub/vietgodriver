// Chạy cùng bộ test Firebase Emulator: đánh dấu giờ giấc trên web -> bot nhận; không chặn trạng thái bot gửi lên sau đó.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { adminDb } from '../api/_lib/admin.ts';
import { syncBotRecords, webChangesSince } from '../api/_lib/core.ts';
import { attendanceDocId, addDays, vnToday, type BotRecord } from '../shared/model.ts';

// CHỈ chạy trên Firebase Emulator: không có FIRESTORE_EMULATOR_HOST thì bỏ qua (tránh ghi vào dữ liệu thật)
const onEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const db = onEmulator ? adminDb() : (null as any);
const today = vnToday();
const day = addDays(today, -2);

before(async () => {
  if (!onEmulator) return;
  await db.collection('drivers').doc('t1').set({ id: 't1', code: 'TX-101', name: 'Tài Xế Giờ Giấc', phone: '0395987438', approvalStatus: 'pending', isRevoked: false, updatedAt: '2026-01-01' }); // 'pending': không lẫn vào danh sách tài xế của test khác
});

const rec = (over: Partial<BotRecord> = {}): BotRecord => ({
  id: 'att-tg', driverId: 'drv-x', driverName: 'Tài Xế Giờ Giấc', driverPhone: '0395987438', date: day,
  checkInTime: '08:05:00', status: 'on_time', workHoursExpected: '6h - 14h', registeredHours: '6h - 14h', firstSeenTime: '08:05:00', ...over,
});

test('giờ giấc: bot gửi khung đăng ký / giờ báo online, quản lý đánh dấu, bot nhận lại', { skip: !onEmulator && 'chỉ chạy trên Firebase Emulator' }, async () => {
  assert.equal((await syncBotRecords(db, [rec()]))[0].result, 'written');
  const ref = db.collection('driver_attendance').doc(attendanceDocId(day, 't1'));
  let doc = (await ref.get()).data()!;
  assert.equal(doc.registeredRange, '6h - 14h');
  assert.equal(doc.firstSeenAt, new Date(Date.parse(day + 'T08:05:00+07:00')).toISOString());

  // Quản lý đánh dấu (giống setTimingFlag trên web)
  const since = new Date(Date.now() - 1000).toISOString();
  const t = new Date().toISOString();
  await ref.update({ timingFlag: { type: 'late_start', note: '8h chưa thấy', by: 'Linh', at: t }, updatedAt: t, updatedBy: 'Linh', botSyncedAt: t });
  const changes = await webChangesSince(db, since);
  const c = changes.find(x => x.driverId === 't1');
  assert.ok(c, 'bot nhận được thay đổi của ngày ' + day);
  assert.equal(c!.timingFlag?.type, 'late_start');

  // Bot gửi kết thúc ca sau đó: trạng thái vẫn được cập nhật, đánh dấu giữ nguyên
  await syncBotRecords(db, [rec({ status: 'completed', checkOutTime: '14:00:00', autoOffline: true, timingAdviceAt: today })]);
  doc = (await ref.get()).data()!;
  assert.equal(doc.status, 'off_duty');
  assert.equal(doc.autoOffline, true);
  assert.equal(doc.timingAdviceAt, today);
  assert.equal(doc.timingFlag.type, 'late_start');
});
