// Chạy: npx firebase emulators:exec --only firestore,auth --project demo-vietgo "npm test"
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { adminDb } from '../api/_lib/admin.ts';
import { syncBotRecords, webChangesSince, login, changePassword, activeDriversForBot, upsertUser } from '../api/_lib/core.ts';
import { attendanceDocId, vnToday, type BotRecord } from '../shared/model.ts';

const db = adminDb();
const today = vnToday();

before(async () => {
  const drivers = [
    { id: 'd1', code: 'TX-001', name: 'Đậu Văn Học', phone: '0912 348 813', licensePlate: '36AB-12345', approvalStatus: 'approved', isRevoked: false },
    { id: 'd2', code: 'TX-002', name: 'Mai Đắc Anh', phone: '0987002206', approvalStatus: 'approved', isRevoked: false },
    { id: 'd3', code: 'TX-003', name: 'Người Nghỉ', phone: '0900000001', approvalStatus: 'approved', workingType: 'resigned' },
    { id: 'd4', code: 'TX-004', name: 'Bị Thu Hồi', phone: '0900000002', approvalStatus: 'approved', isRevoked: true },
    { id: 'd5', code: 'TX-005', name: 'Chờ Duyệt', phone: '0900000003', approvalStatus: 'pending' },
  ];
  for (const d of drivers) await db.collection('drivers').doc(d.id).set(d);
  await db.collection('system_users').doc('usr-admin-root').set({ username: 'admin', displayName: 'Admin Tổng', role: 'super_admin', passwordHash: Buffer.from('admin123').toString('base64'), isActive: true });
  await db.collection('system_users').doc('usr-x').set({ username: 'nhanvien', role: 'staff', passwordHash: Buffer.from('Manh-Pass-99').toString('base64'), isActive: true });
});

test('chỉ trả tài xế đang hoạt động cho bot, có mã 4 số đuôi', async () => {
  const list = await activeDriversForBot(db);
  assert.deepEqual(list.map(d => d.id).sort(), ['d1', 'd2']);
  assert.equal(list.find(d => d.id === 'd1')!.tail, '8813');
  assert.equal(list.find(d => d.id === 'd1')!.phone, '0912348813');
});

const rec = (over: Partial<BotRecord> = {}): BotRecord => ({
  id: 'att-1', driverId: 'drv-vg-02', driverName: 'Đậu Văn Học', driverPhone: '0912348813', licensePlate: '36B-8813',
  date: today, checkInTime: '06:28:15', status: 'on_time', workHoursExpected: '6h-14h', rawZaloMessage: 'online8813 6h-14h', ...over,
});

test('ghi điểm danh từ bot, gửi lại không ghi trùng', async () => {
  const r1 = await syncBotRecords(db, [rec()]);
  assert.equal(r1[0].result, 'written');
  const r2 = await syncBotRecords(db, [rec()]);
  assert.equal(r2[0].result, 'unchanged');
  const doc = (await db.collection('driver_attendance').doc(attendanceDocId(today, 'd1')).get()).data()!;
  assert.equal(doc.status, 'on_duty');
  assert.equal(doc.driverId, 'd1');
  assert.equal(doc.timeRange, '6h-14h');
  assert.equal(doc.checkInTime, new Date(Date.parse(today + 'T06:28:15+07:00')).toISOString());
  const ev = await db.collection('driver_attendance_events').where('driverId', '==', 'd1').get();
  assert.equal(ev.size, 1);
});

test('khoá nhận đơn, kết thúc ca và tài xế lạ', async () => {
  const r = await syncBotRecords(db, [
    rec({ status: 'late', lateMinutes: 20, dispatchRestricted: true }),
    rec({ id: 'att-x', driverPhone: '0999999999', driverName: 'Không Có', licensePlate: '' }),
    { id: 'bad', date: 'hôm nay' } as any,
  ]);
  assert.deepEqual(r.map(x => x.result), ['written', 'no_driver', 'invalid']);
  let doc = (await db.collection('driver_attendance').doc(attendanceDocId(today, 'd1')).get()).data()!;
  assert.equal(doc.dispatchLocked, true);
  assert.equal(doc.late, true);
  await syncBotRecords(db, [rec({ status: 'completed', checkOutTime: '14:05:00' })]);
  doc = (await db.collection('driver_attendance').doc(attendanceDocId(today, 'd1')).get()).data()!;
  assert.equal(doc.status, 'off_duty');
  assert.ok(doc.checkOutTime);
});

test('bản ghi bot không có SĐT vẫn khớp theo tên duy nhất', async () => {
  const r = await syncBotRecords(db, [rec({ id: 'att-2', driverPhone: '', driverName: 'mai dac anh', licensePlate: '36B-2206' })]);
  assert.equal(r[0].result, 'written');
});

test('thay đổi trên web được trả về cho bot, sửa của web không bị bot ghi đè khi bot không đổi', async () => {
  const id = attendanceDocId(today, 'd1');
  const later = new Date(Date.now() + 1000).toISOString();
  await db.collection('driver_attendance').doc(id).update({ dispatchLocked: false, updatedBy: 'admin', updatedAt: later });
  const changes = await webChangesSince(db, new Date(Date.now() - 60_000).toISOString());
  assert.ok(changes.some(c => c.id === id && c.dispatchLocked === false));
  const r = await syncBotRecords(db, [rec({ status: 'completed', checkOutTime: '14:05:00' })]);
  assert.equal(r[0].result, 'unchanged');
  const doc = (await db.collection('driver_attendance').doc(id).get()).data()!;
  assert.equal(doc.dispatchLocked, false);
});

test('đăng nhập tài khoản cũ: chuyển sang mật khẩu băm, bắt đổi mật khẩu yếu', async () => {
  await assert.rejects(login(db, 'admin', 'sai'), /Sai tên/);
  const u = await login(db, 'Admin', 'admin123');
  assert.equal(u.role, 'admin');
  assert.equal(u.mustChangePassword, true);
  const stored = (await db.collection('ops_users').doc(u.id).get()).data()!;
  assert.match(stored.passwordHash, /^scrypt\$/);
  await assert.rejects(changePassword(db, u.id, 'admin123', 'admin123'), /mặc định|8 ký tự/);
  await changePassword(db, u.id, 'admin123', 'Mat-Khau-Moi-2026');
  await assert.rejects(login(db, 'admin', 'admin123'), /Sai tên/);
  assert.equal((await login(db, 'admin', 'Mat-Khau-Moi-2026')).mustChangePassword, false);
  const nv = await login(db, 'nhanvien', 'Manh-Pass-99');
  assert.equal(nv.role, 'manager');
  assert.equal(nv.mustChangePassword, false);
});

test('tạo tài khoản mới, chặn trùng tên', async () => {
  await upsertUser(db, { username: 'cuong', displayName: 'Anh Cương', role: 'manager', password: 'Cuong-2026!' });
  await assert.rejects(upsertUser(db, { username: 'cuong', password: 'Khac-2026!!' }), /đã có/);
  assert.equal((await login(db, 'cuong', 'Cuong-2026!')).mustChangePassword, true);
});

test('bot gửi bản cũ (còn khoá) ngay sau khi web mở khoá: giữ mở khoá của web', async () => {
  const id = attendanceDocId(today, 'd2');
  await syncBotRecords(db, [rec({ id: 'att-9', driverPhone: '0987002206', driverName: 'Mai Đắc Anh', status: 'late', dispatchRestricted: true })]);
  await db.collection('driver_attendance').doc(id).update({ dispatchLocked: false, updatedBy: 'Anh Cương', updatedAt: new Date(Date.now() + 5).toISOString() });
  await new Promise(r => setTimeout(r, 20));
  const r = await syncBotRecords(db, [rec({ id: 'att-9', driverPhone: '0987002206', driverName: 'Mai Đắc Anh', status: 'late', dispatchRestricted: true, note: 'đổi khác' })]);
  assert.equal(r[0].result, 'written');
  const doc = (await db.collection('driver_attendance').doc(id).get()).data()!;
  assert.equal(doc.dispatchLocked, false);
  assert.equal(doc.updatedBy, 'Anh Cương');
  // Sau khi bot đã nhận và áp dụng mở khoá, bản mới của bot được ghi bình thường.
  await syncBotRecords(db, [rec({ id: 'att-9', driverPhone: '0987002206', driverName: 'Mai Đắc Anh', status: 'completed', checkOutTime: '20:00:00', dispatchRestricted: false })]);
  const doc2 = (await db.collection('driver_attendance').doc(id).get()).data()!;
  assert.equal(doc2.status, 'off_duty');
  assert.equal(doc2.updatedBy, 'bot');
});
