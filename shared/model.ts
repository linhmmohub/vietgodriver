/**
 * Mô hình dữ liệu dùng chung cho web, API và bot.
 * Giữ nguyên tên collection và tên trường của hệ thống cũ để dữ liệu cũ đọc được ngay.
 */

export const COL = {
  drivers: 'drivers',
  attendance: 'driver_attendance',
  events: 'driver_attendance_events',
  expenses: 'expenses',
  users: 'ops_users',
  legacyUsers: 'system_users',
  audit: 'audit_logs',
  receipts: 'bot_receipts',
  botStatus: 'bot_status',
  changeRequests: 'driver_change_requests',
} as const;

export type Role = 'admin' | 'manager';

export interface Driver {
  id: string;
  code: string;
  name: string;
  phone: string;
  licensePlate?: string;
  joinDate?: string;
  workingType?: string; // fulltime | parttime | resigned
  approvalStatus?: string; // approved | pending | rejected
  hasHelmet?: boolean;
  helmetQuantity?: number;
  hasShirt?: boolean;
  shirtSize?: string;
  shirtQuantity?: number;
  hasDeliveryBox?: boolean;
  boxQuantity?: number;
  paymentStatus?: string;
  uniformFeeRequired?: number;
  uniformFeePaid?: number;
  paymentDate?: string;
  isRevoked?: boolean;
  revocationDate?: string;
  revocationReasonDetail?: string;
  refundStatus?: string;
  refundAmount?: number;
  refundDate?: string;
  generalNote?: string;
  zaloName?: string;
  /** Zalo đã gắn với tài xế: chỉ tài khoản này được điểm danh bằng mã của tài xế. */
  zaloUserId?: string;
  zaloBoundName?: string;
  zaloBoundAt?: string;
  /** Khu vực / nhóm Zalo của tài xế (Còng, Hải Lĩnh, Hải Bình). Bot dùng để nhắc 08:30 / chốt 09:00 đúng nhóm. */
  area?: string;
  /** Không làm thường xuyên: miễn điểm danh bắt buộc (không bị nhắc 8:30, không bị khoá 9:00). Chỉ Quản trị bật/tắt. */
  attendanceExempt?: boolean;
  exemptAt?: string;
  exemptBy?: string;
  exemptReason?: string;
  updatedAt?: string;
  [extra: string]: unknown;
}

/** on_duty: đang chạy · off_duty: đã nghỉ ca · emergency_leave: báo nghỉ · standby: chờ · absent: không điểm danh */
export type DayStatus = 'on_duty' | 'off_duty' | 'emergency_leave' | 'standby' | 'absent';

export interface Attendance {
  id: string;
  driverId: string;
  driverCode: string;
  driverName: string;
  driverPhone: string;
  licensePlate?: string;
  workingType?: string;
  date: string;
  shift?: string;
  status: DayStatus;
  checkInTime?: string; // ISO
  checkOutTime?: string; // ISO
  timeRange?: string; // "8h-14h"
  late?: boolean;
  lateMinutes?: number;
  dispatchLocked?: boolean;
  lockReason?: string;
  lockChangedAt?: string;
  lockChangedBy?: string;
  note?: string;
  source?: 'zalo' | 'web' | 'bot_legacy';
  botRecordId?: string;
  zaloSenderName?: string;
  rawMessage?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface AttendanceEvent {
  id: string;
  driverId: string;
  driverCode: string;
  driverName: string;
  date: string;
  eventType: 'check_in' | 'check_out' | 'status_update' | 'lock' | 'unlock' | 'checkin_rejected' | 'zalo_bound' | 'zalo_unbound';
  status?: DayStatus;
  occurredAt: string;
  note?: string;
  recordedBy: 'driver' | 'dispatcher' | 'bot';
  actor?: string;
}

export interface Expense {
  id: string;
  date: string;
  title: string;
  category: string;
  amount: number;
  recipient?: string;
  internalNote?: string;
  createdAt: string;
}

export const STATUS_LABEL: Record<DayStatus, string> = {
  on_duty: 'Đang chạy',
  off_duty: 'Đã nghỉ ca',
  emergency_leave: 'Báo nghỉ',
  standby: 'Chờ điều phối',
  absent: 'Không điểm danh',
};

export const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '');

/** Mã điểm danh = 4 số cuối số điện thoại (giống cú pháp online3389 của bot). */
export const attendanceCode = (d: Pick<Driver, 'phone'>) => digits(d.phone).slice(-4);

export const isResigned = (d: Driver) =>
  d.workingType === 'resigned' || (d as any).status === 'resigned' || (d as any).status === 'inactive' || (d as any).active === false;

/** Tài xế đang hoạt động: đã duyệt, chưa thu hồi, chưa nghỉ việc. */
export const isActiveDriver = (d: Driver) =>
  !!d.name && !d.isRevoked && !isResigned(d) && d.approvalStatus !== 'rejected' && d.approvalStatus !== 'pending';

export const attendanceDocId = (date: string, driverId: string) => `attendance_${date}_${driverId}`;

/** Ngày giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */
export function vnNow(now = new Date()) {
  const t = new Date(now.getTime() + 7 * 3600_000);
  const date = t.toISOString().slice(0, 10);
  return { date, hour: t.getUTCHours(), minute: t.getUTCMinutes() };
}

export const vnToday = (now = new Date()) => vnNow(now).date;

/** Các buổi để thống kê ai online (giờ VN, phút từ 0h). Muốn đổi giờ buổi thì sửa ở đây. */
export const DAY_PARTS = [
  { key: 'sang', label: 'Sáng', from: 6 * 60, to: 12 * 60 },
  { key: 'chieu', label: 'Chiều', from: 12 * 60, to: 18 * 60 },
  { key: 'toi', label: 'Tối', from: 18 * 60, to: 24 * 60 },
] as const;
export type DayPartKey = typeof DAY_PARTS[number]['key'];

/** "8h - 12h", "18h30 - 22h", "6:30 - 22h", "06:00 - 14:00", "full" -> [phút bắt đầu, phút kết thúc]. */
export function parseTimeRange(s?: string): [number, number] | null {
  const t = (s || '').toLowerCase();
  if (/full|cả\s*ngày|ca\s*ngay|toàn\s*ca|toan\s*ca/.test(t) && !/\d/.test(t)) return [6 * 60, 24 * 60];
  const nums = [...t.matchAll(/(\d{1,2})\s*(?:(?:h|g|giờ|:)\s*(\d{2})?)?/g)]
    .map(m => +m[1] * 60 + (m[2] ? +m[2] : 0)).filter(x => x <= 24 * 60);
  if (nums.length < 2) return null;
  let [a, b] = nums;
  if (b <= a) b = Math.min(24 * 60, b + 12 * 60); // "8h - 2h" -> 8h - 14h
  return b > a ? [a, b] : null;
}

/** Giờ VN (phút) từ ISO. */
const vnMinutes = (iso?: string) => {
  if (!iso) return null;
  const t = new Date(Date.parse(iso) + 7 * 3600_000);
  return isNaN(t.getTime()) ? null : t.getUTCHours() * 60 + t.getUTCMinutes();
};

/** Buổi nghỉ nửa ngày ghi trong lý do ("... (nghỉ buổi chiều)"); rỗng = nghỉ cả ngày. */
export function leaveDayPart(note?: string): DayPartKey | '' {
  const t = (note || '').toLowerCase();
  if (/nghỉ buổi sáng/.test(t)) return 'sang';
  if (/nghỉ buổi chiều/.test(t)) return 'chieu';
  if (/nghỉ buổi tối/.test(t)) return 'toi';
  return '';
}

export type DayPartState = 'online' | 'leave' | 'missing' | 'other';

/** Tình trạng một tài xế trong một buổi. */
export function dayPartState(a: Attendance | undefined, part: typeof DAY_PARTS[number]): DayPartState {
  if (!a || a.status === 'absent') return 'missing';
  if (a.status === 'emergency_leave') {
    const half = leaveDayPart(a.note);
    return !half || half === part.key ? 'leave' : 'missing';
  }
  if (a.status === 'on_duty' || a.status === 'off_duty' || a.status === 'standby') {
    let r = parseTimeRange(a.timeRange);
    if (!r) {
      const s = vnMinutes(a.checkInTime);
      if (s == null) return 'online';
      r = [s, vnMinutes(a.checkOutTime) ?? 24 * 60];
    }
    return r[0] < part.to && r[1] > part.from ? 'online' : 'other';
  }
  return 'missing';
}

export function addDays(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Bản ghi điểm danh trong bot Zalo (attendance_records.json). */
export interface BotRecord {
  id: string;
  driverId: string;
  driverName: string;
  driverPhone?: string;
  licensePlate?: string;
  date: string;
  shiftName?: string;
  checkInTime?: string; // HH:mm:ss giờ VN
  checkOutTime?: string;
  status: 'on_time' | 'late' | 'leave' | 'absent' | 'in_progress' | 'completed' | string;
  lateMinutes?: number;
  workHoursExpected?: string;
  dispatchRestricted?: boolean;
  leaveReason?: string;
  note?: string;
  rawZaloMessage?: string;
  zaloSenderName?: string;
  createdAt?: string;
}

export function mapBotStatus(s: string): DayStatus {
  switch (s) {
    case 'completed': return 'off_duty';
    case 'leave': return 'emergency_leave';
    case 'absent': return 'absent';
    default: return 'on_duty'; // on_time, late, in_progress
  }
}

/** "06:28:15" ngày 2026-09-29 giờ VN -> ISO UTC. */
export function vnTimeToIso(date: string, hms?: string) {
  if (!hms || !/^\d{1,2}:\d{2}/.test(hms)) return undefined;
  const [h, m, s = '0'] = hms.split(':');
  const ms = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +h - 7, +m, +s);
  return new Date(ms).toISOString();
}

/** Ghép bản ghi bot vào bản ghi ngày của web. Chỉ đụng các trường bot quản lý. */
export function botRecordToAttendance(rec: BotRecord, driver: Driver, nowIso: string, source: Attendance['source'] = 'zalo'): Attendance {
  const status = mapBotStatus(rec.status);
  const out: Attendance = {
    id: attendanceDocId(rec.date, driver.id),
    driverId: driver.id,
    driverCode: driver.code || '',
    driverName: driver.name,
    driverPhone: digits(driver.phone),
    licensePlate: driver.licensePlate || rec.licensePlate || '',
    workingType: driver.workingType || 'fulltime',
    date: rec.date,
    shift: rec.shiftName || 'flexible',
    status,
    timeRange: rec.workHoursExpected || '',
    late: rec.status === 'late' || (rec.lateMinutes ?? 0) > 0,
    lateMinutes: rec.lateMinutes ?? 0,
    dispatchLocked: !!rec.dispatchRestricted,
    note: rec.leaveReason || rec.note || '',
    source,
    botRecordId: rec.id,
    zaloSenderName: rec.zaloSenderName || '',
    rawMessage: (rec.rawZaloMessage || '').slice(0, 500),
    updatedAt: nowIso,
    updatedBy: 'bot',
  };
  const inIso = vnTimeToIso(rec.date, rec.checkInTime);
  const outIso = vnTimeToIso(rec.date, rec.checkOutTime);
  if (inIso && status !== 'absent') out.checkInTime = inIso;
  if (outIso) out.checkOutTime = outIso;
  return out;
}

/** Tìm tài xế cho một bản ghi bot: ưu tiên số điện thoại, rồi biển số, rồi tên (chỉ khi tên là duy nhất). */
export function matchDriver(rec: Pick<BotRecord, 'driverPhone' | 'licensePlate' | 'driverName'>, drivers: Driver[]): Driver | undefined {
  const phone = digits(rec.driverPhone);
  if (phone.length >= 9) {
    const hit = drivers.filter(d => digits(d.phone) === phone || digits(d.phone).slice(-9) === phone.slice(-9));
    if (hit.length === 1) return hit[0];
  }
  const plate = (rec.licensePlate || '').replace(/[\s.\-]/g, '').toUpperCase();
  if (plate && !/^36B\d{4}$/.test(plate)) { // 36B-xxxx là biển giả do bot tự đặt
    const hit = drivers.filter(d => (d.licensePlate || '').replace(/[\s.\-]/g, '').toUpperCase() === plate);
    if (hit.length === 1) return hit[0];
  }
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const name = norm(rec.driverName || '');
  if (name) {
    const hit = drivers.filter(d => norm(d.name) === name);
    if (hit.length === 1) return hit[0];
  }
  return undefined;
}

/** Dạng gọn trả cho bot (giữ đúng hợp đồng cũ của /api/drivers). */
export function driverForBot(d: Driver) {
  return {
    id: d.id,
    code: d.code || '',
    name: d.name,
    phone: digits(d.phone),
    tail: attendanceCode(d),
    licensePlate: (d.licensePlate || '').trim().toUpperCase(),
    workingType: d.workingType || 'fulltime',
    shiftStatus: 'not_checked_in',
    online: false,
    isRevoked: false,
    zaloUserId: String(d.zaloUserId || ''),
    attendanceExempt: !!d.attendanceExempt,
    area: String(d.area || ''),
  };
}

/** Các trường "không làm thường xuyên": chỉ đổi qua nút của Quản trị (có nhật ký), form hồ sơ không ghi đè. */
/** Các khu vực (trùng tên khu vực trong ZALO_GROUPS của bot). */
export const AREAS = ['Còng', 'Hải Lĩnh', 'Hải Bình'] as const;

export const EXEMPT_FIELDS = ['attendanceExempt', 'exemptAt', 'exemptBy', 'exemptReason'] as const;

/** Các trường gắn Zalo: chỉ bot (gắn lần đầu) và Quản trị (gỡ gắn) được đổi, form hồ sơ không ghi đè. */
export const ZALO_BIND_FIELDS = ['zaloUserId', 'zaloBoundName', 'zaloBoundAt', 'zaloUnboundAt', 'zaloUnboundBy'] as const;
