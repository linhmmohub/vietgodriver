// Kiểm thử báo cáo giờ giấc (không cần Firebase): node --import tsx --test test/timing.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botRecordToAttendance, dayTiming, timingSummary, type BotRecord, type Driver } from '../shared/model';

const drv: Driver = { id: 'd1', code: 'TX-001', name: 'Hà Trọng Huy', phone: '0395987438' };
const att = (r: Partial<BotRecord>) => botRecordToAttendance({ id: 'att-1', driverId: 'd1', driverName: drv.name, date: '2026-12-15', status: 'on_time', ...r } as BotRecord, drv, '2026-12-15T00:00:00Z');

test('Đăng ký 6h-14h, 8h05 mới báo online = sai giờ (muộn 125 phút)', () => {
  const t = dayTiming(att({ checkInTime: '08:05:00', workHoursExpected: '6h - 14h', registeredHours: '6h - 14h', firstSeenTime: '08:05:00' }));
  assert.equal(t.kind, 'wrong'); assert.equal(t.lateMin, 125);
});
test('Điểm danh 7h39 cho khung 14h-22h = đúng giờ', () => {
  assert.equal(dayTiming(att({ checkInTime: '07:39:23', workHoursExpected: '14h - 22h' })).kind, 'ok');
});
test('Off 9h trong khung 7h-11h = sai (off sớm); tự offline lúc 11h = đúng', () => {
  const early = dayTiming(att({ status: 'completed', checkInTime: '07:05:00', checkOutTime: '09:00:00', workHoursExpected: '7h - 11h' }));
  assert.equal(early.kind, 'wrong'); assert.equal(early.earlyMin, 120);
  const auto = dayTiming(att({ status: 'completed', checkInTime: '07:05:00', checkOutTime: '11:00:00', workHoursExpected: '7h - 11h', autoOffline: true }));
  assert.equal(auto.kind, 'ok');
});
test('Điểm danh trước từ tối hôm qua: không lấy giờ nhắn 21h30 làm giờ lên app', () => {
  const t = dayTiming(att({ checkInTime: '21:30:00', workHoursExpected: '6h - 14h', preRegistered: true, note: 'Điểm danh sớm từ 21h đêm hôm trước' }));
  assert.equal(t.kind, 'ok'); assert.equal(t.seenMin, undefined);
});
test('Quản lý đánh dấu: chưa thấy lên app = sai; đúng giờ = bỏ lỗi tự động', () => {
  const a = att({ checkInTime: '21:30:00', workHoursExpected: '6h - 14h', preRegistered: true });
  assert.equal(dayTiming({ ...a, timingFlag: { type: 'late_start', note: '8h chưa thấy', by: 'Linh', at: 'x' } }).kind, 'wrong');
  const b = att({ checkInTime: '08:05:00', workHoursExpected: '6h - 14h' });
  assert.equal(dayTiming({ ...b, timingFlag: { type: 'ok', by: 'Linh', at: 'x' } }).kind, 'ok');
});
test('Ca qua đêm 18h-2h: off 1h sáng = sớm 60 phút', () => {
  const t = dayTiming(att({ status: 'completed', checkInTime: '17:50:00', checkOutTime: '01:00:00', workHoursExpected: '18h - 2h' }));
  assert.equal(t.kind, 'wrong'); assert.equal(t.earlyMin, 60);
});
test('Báo nghỉ / không điểm danh', () => {
  assert.equal(dayTiming(att({ status: 'leave' })).kind, 'leave');
  assert.equal(dayTiming(att({ status: 'absent' })).kind, 'absent');
  assert.equal(dayTiming(undefined, '2026-12-15').kind, 'none');
});
test('Chuỗi sai giờ: ngày nghỉ không cắt chuỗi, ngày đúng giờ thì cắt', () => {
  const mk = (date: string, kind: any) => ({ date, kind });
  const s = timingSummary([mk('2026-12-13', 'ok'), mk('2026-12-14', 'wrong'), mk('2026-12-15', 'leave'), mk('2026-12-16', 'wrong'), mk('2026-12-17', 'wrong'), mk('2026-12-18', 'ok')], '2026-12-18');
  assert.equal(s.streak, 3, 'hôm nay đúng giờ (ca chưa xong) không cắt chuỗi');
  assert.equal(s.wrong, 3); assert.equal(s.leave, 1); assert.equal(s.onTimeRate, 40);
  const s2 = timingSummary([mk('2026-12-15', 'wrong'), mk('2026-12-16', 'ok'), mk('2026-12-17', 'wrong')], '2026-12-18');
  assert.equal(s2.streak, 1);
});

test('Giờ hoạt động: full time "Cả ngày (6h - 23h59)" tính từ lúc nhắn tới 23h59', async () => {
  const { validWorkHours, parseWorkWindow } = await import('../shared/model');
  assert.deepEqual(parseWorkWindow('Cả ngày (6h - 23h59)'), { startMin: 360, endMin: 1439 });
  assert.equal(dayTiming(att({ checkInTime: '06:10:00', workHoursExpected: 'Cả ngày (6h - 23h59)' })).kind, 'ok');
  // Full time tính từ lúc tài xế nhắn: 8h mới báo vẫn đúng giờ, nhưng tự off 15h là off sớm
  assert.equal(dayTiming(att({ checkInTime: '08:00:00', workHoursExpected: 'Cả ngày (6h - 23h59)' })).kind, 'ok');
  assert.equal(dayTiming(att({ status: 'completed', checkInTime: '08:00:00', checkOutTime: '15:00:00', workHoursExpected: 'Cả ngày (6h - 23h59)' })).kind, 'wrong');
  assert.ok(validWorkHours('06:00', '23:59'));
  assert.ok(!validWorkHours('23:00', '06:00'));
  assert.ok(!validWorkHours('6:00', '23:59'));
});
