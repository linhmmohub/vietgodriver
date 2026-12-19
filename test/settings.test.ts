// Chỉ chạy trên Firebase Emulator: giờ hoạt động gửi cho bot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminDb } from '../api/_lib/admin.ts';
import { opsSettingsForBot } from '../api/_lib/core.ts';

const pickHours = (x: any) => ({ workStart: x.workStart, workEnd: x.workEnd });
const onEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;

test('giờ hoạt động: mặc định 06:00-23:59, đọc cài đặt Quản trị, cài đặt sai thì dùng mặc định', { skip: !onEmulator && 'chỉ chạy trên Firebase Emulator' }, async () => {
  const db = adminDb();
  const ref = db.collection('ops_settings').doc('main');
  await ref.delete();
  assert.deepEqual(pickHours(await opsSettingsForBot(db)), { workStart: '06:00', workEnd: '23:59' });
  await ref.set({ workStart: '06:30', workEnd: '23:00' });
  assert.deepEqual(pickHours(await opsSettingsForBot(db)), { workStart: '06:30', workEnd: '23:00' });
  await ref.set({ workStart: '23:00', workEnd: '06:00' });
  assert.deepEqual(pickHours(await opsSettingsForBot(db)), { workStart: '06:00', workEnd: '23:59' });
  await ref.set({ rainOn: true, rainMultiplier: 1.4 });
  const s = await opsSettingsForBot(db);
  assert.equal(s.rainOn, true); assert.equal(s.rainMultiplier, 1.4); assert.equal(s.nightStart, '22:00'); assert.equal(s.nightMultiplier, 1.5);
  await ref.delete();
});
