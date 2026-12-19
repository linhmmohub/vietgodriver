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
  settings: 'ops_settings',
} as const;

/** [Giờ hoạt động] Giờ hoạt động VietGo (Cài đặt). Tài xế báo "full time / cả ngày" = làm cả khung này. Bot lấy về cùng danh sách tài xế. */
export interface OpsSettings extends Partial<SurgeSettings> { workStart: string; workEnd: string; updatedAt?: string; updatedBy?: string }
export const DEFAULT_OPS_SETTINGS: OpsSettings = { workStart: '06:00', workEnd: '23:59' };

/**
 * [Mưa - giờ đêm - thanh tra] Quản trị bật "Trời mưa" -> bot báo @All 3 nhóm, giá xN. Giờ đêm -> bot báo @All trước N phút.
 * Ban thanh tra: bot gửi 2 lần/ngày vào giờ ngẫu nhiên trong các khung, nội dung theo thời tiết Nghi Sơn lúc đó, kèm ảnh.
 */
export interface SurgeSettings {
  rainOn: boolean; rainOnAt: string; rainMultiplier: number;
  nightOn: boolean; nightStart: string; nightEnd: string; nightMultiplier: number; nightNoticeMin: number;
  inspectOn: boolean; inspectWindows: string; inspectTagAll: boolean;
}
export const DEFAULT_SURGE_SETTINGS: SurgeSettings = {
  rainOn: false, rainOnAt: '', rainMultiplier: 1.3,
  nightOn: true, nightStart: '22:00', nightEnd: '23:59', nightMultiplier: 1.5, nightNoticeMin: 20,
  inspectOn: true, inspectWindows: '09:00-12:00,15:00-22:00', inspectTagAll: false,
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** "09:00-12:00,15:00-22:00" -> các khung hợp lệ. Có khung sai thì trả null. */
export function parseInspectWindows(s: string): { start: string; end: string }[] | null {
  const parts = String(s || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const out = parts.map(p => { const [a, b] = p.split('-').map(x => x.trim()); return HHMM.test(a) && HHMM.test(b) && b > a ? { start: a, end: b } : null; });
  return out.every(Boolean) ? out as { start: string; end: string }[] : null;
}
/** Kiểm tra cài đặt mưa / đêm / thanh tra. Trả câu báo lỗi, hoặc null nếu hợp lệ. */
export function surgeSettingsError(x: Partial<SurgeSettings>): string | null {
  const mult = (n: any) => Number.isFinite(Number(n)) && Number(n) >= 1 && Number(n) <= 5;
  if (x.rainMultiplier !== undefined && !mult(x.rainMultiplier)) return 'Hệ số giá mưa phải từ 1 đến 5 (VD 1.3 = tăng 30%).';
  if (x.nightMultiplier !== undefined && !mult(x.nightMultiplier)) return 'Hệ số giá đêm phải từ 1 đến 5 (VD 1.5 = tăng 50%).';
  if ((x.nightStart !== undefined || x.nightEnd !== undefined) && !validWorkHours(String(x.nightStart), String(x.nightEnd))) return 'Giờ đêm không hợp lệ: giờ kết thúc phải sau giờ bắt đầu (VD 22:00 đến 23:59).';
  if (x.nightNoticeMin !== undefined && !(Number.isInteger(Number(x.nightNoticeMin)) && Number(x.nightNoticeMin) >= 0 && Number(x.nightNoticeMin) <= 120)) return 'Số phút báo trước giờ đêm phải từ 0 đến 120.';
  if (x.inspectWindows !== undefined && !parseInspectWindows(x.inspectWindows)) return 'Khung giờ thanh tra không hợp lệ (VD 09:00-12:00,15:00-22:00).';
  return null;
}
/** Cài đặt gửi cho bot: trường nào thiếu / sai thì dùng mặc định. */
export function surgeForBot(d: Partial<SurgeSettings>): SurgeSettings {
  const D = DEFAULT_SURGE_SETTINGS;
  const okMult = (n: any, def: number) => (Number.isFinite(Number(n)) && Number(n) >= 1 && Number(n) <= 5 ? Math.round(Number(n) * 100) / 100 : def);
  const night = validWorkHours(String(d.nightStart), String(d.nightEnd)) ? { nightStart: String(d.nightStart), nightEnd: String(d.nightEnd) } : { nightStart: D.nightStart, nightEnd: D.nightEnd };
  const notice = Number(d.nightNoticeMin);
  return {
    rainOn: d.rainOn === undefined ? D.rainOn : !!d.rainOn,
    rainOnAt: String(d.rainOnAt || ''),
    rainMultiplier: okMult(d.rainMultiplier, D.rainMultiplier),
    nightOn: d.nightOn === undefined ? D.nightOn : !!d.nightOn,
    ...night,
    nightMultiplier: okMult(d.nightMultiplier, D.nightMultiplier),
    nightNoticeMin: d.nightNoticeMin !== undefined && Number.isInteger(notice) && notice >= 0 && notice <= 120 ? notice : D.nightNoticeMin,
    inspectOn: d.inspectOn === undefined ? D.inspectOn : !!d.inspectOn,
    inspectWindows: d.inspectWindows && parseInspectWindows(d.inspectWindows) ? String(d.inspectWindows) : D.inspectWindows,
    inspectTagAll: !!d.inspectTagAll,
  };
}
/** 1.3 -> "30%" */
export const surgePct = (m: number) => `${Math.round((Number(m) - 1) * 100)}%`;
/** "HH:mm" hợp lệ và giờ kết thúc sau giờ bắt đầu. */
export function validWorkHours(start: string, end: string) {
  const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  return ok(start) && ok(end) && end > start;
}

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
  /** [Giờ giấc] Khung giờ tài xế đăng ký lần đầu trong ngày (đổi trước giờ bắt đầu thì lấy khung mới). */
  registeredRange?: string;
  /** [Giờ giấc] Lần đầu tài xế báo online trong ngày (ISO). Điểm danh trước từ tối hôm qua thì chưa có. */
  firstSeenAt?: string;
  /** [Giờ giấc] Điểm danh trước từ tối hôm trước. */
  preRegistered?: boolean;
  /** [Giờ giấc] Bot tự chuyển OFFLINE khi hết khung giờ (không phải tài xế tự off). */
  autoOffline?: boolean;
  /** [Giờ giấc] Quản lý đánh dấu: sai giờ (late_start / early_off / no_show) hoặc bỏ lỗi tự động (ok). */
  timingFlag?: TimingFlag | null;
  /** [Giờ giấc] Ngày bot đã nhắc nhở trong nhóm vì sai giờ nhiều ngày liền. */
  timingAdviceAt?: string;
}

export type TimingFlagType = 'late_start' | 'early_off' | 'no_show' | 'ok';
export interface TimingFlag { type: TimingFlagType; note?: string; by: string; at: string }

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
  registeredHours?: string;
  firstSeenTime?: string;
  preRegistered?: boolean;
  autoOffline?: boolean;
  timingAdviceAt?: string;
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
  // [Giờ giấc] Thông tin để làm báo cáo giờ giấc (bản bot cũ không gửi thì bỏ qua)
  if (rec.registeredHours) out.registeredRange = rec.registeredHours;
  const seenIso = vnTimeToIso(rec.date, rec.firstSeenTime);
  if (seenIso) out.firstSeenAt = seenIso;
  if (rec.preRegistered) out.preRegistered = true;
  if (rec.autoOffline) out.autoOffline = true;
  if (rec.timingAdviceAt) out.timingAdviceAt = rec.timingAdviceAt;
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

/* ---------------- Giờ giấc: khung đăng ký so với thực tế ---------------- */

/** Ngưỡng (phút): báo online muộn hơn giờ bắt đầu đăng ký / off sớm hơn giờ kết thúc bao nhiêu thì tính sai giờ. Giống bot. */
export const TIMING_LATE_MIN = 15;
export const TIMING_EARLY_MIN = 30;
export const TIMING_STREAK = 3;

export const TIMING_FLAG_LABEL: Record<TimingFlagType, string> = {
  late_start: 'Chưa thấy lên đúng giờ',
  early_off: 'Off sớm',
  no_show: 'Báo online nhưng không chạy',
  ok: 'Đúng giờ (bỏ lỗi tự động)',
};

/**
 * Khung giờ -> phút từ 0h của ngày, giống bot (parseWorkWindow trong server.ts): "7h - 11h", "6h30 - 23h", "08:00 - 14:00",
 * "22h - 6h" (qua đêm -> 1320..1800), "8h - 2h" (ý là 14h). Không rõ -> null.
 */
export function parseWorkWindow(s?: string): { startMin: number; endMin: number } | null {
  const m = (s || '').match(/(\d{1,2})(?:[h:](\d{1,2}))?h?\s*-\s*(\d{1,2})(?:[h:](\d{1,2}))?/i);
  if (!m) return null;
  const sH = Number(m[1]), sM = Number(m[2] || 0), eH = Number(m[3]), eM = Number(m[4] || 0);
  if (sH > 24 || eH > 24 || sM > 59 || eM > 59) return null;
  const startMin = sH * 60 + sM;
  let endMin = eH * 60 + eM;
  if (endMin <= startMin) endMin += (endMin + 720 > startMin && eH < 12) ? 720 : 1440;
  return { startMin, endMin };
}

export const minLabel = (min: number) => {
  const x = ((min % 1440) + 1440) % 1440, h = Math.floor(x / 60), m = x % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
};

export type TimingKind = 'ok' | 'wrong' | 'leave' | 'absent' | 'unknown' | 'none';
export interface DayTiming {
  date: string;
  kind: TimingKind;
  registered?: string;
  /** Phút từ 0h lúc tài xế báo online lần đầu trong ngày. */
  seenMin?: number;
  outMin?: number;
  lateMin?: number;
  earlyMin?: number;
  reason?: string;
  manual?: TimingFlag;
}

const isPreRegistered = (a: Attendance) => !!a.preRegistered || /Điểm danh sớm|điểm danh trước|sớm cho ngày mai/i.test(a.note || '');
const isAutoOffline = (a: Attendance) => !!a.autoOffline || /Tự động OFFLINE/i.test(a.note || '');

/** Giờ giấc 1 ngày của 1 tài xế (cùng cách tính với bot). Không có bản ghi -> 'none'. */
export function dayTiming(a: Attendance | undefined, date = a?.date || ''): DayTiming {
  const out: DayTiming = { date, kind: 'none' };
  if (!a) return out;
  const flag = a.timingFlag && typeof a.timingFlag === 'object' ? a.timingFlag : undefined;
  if (a.status === 'emergency_leave') return { ...out, kind: 'leave' };
  const registered = a.registeredRange || a.timeRange || '';
  if (flag && flag.type !== 'ok') return { ...out, kind: 'wrong', manual: flag, registered, reason: TIMING_FLAG_LABEL[flag.type] + (flag.note ? `: ${flag.note}` : '') };
  if (a.status === 'absent') return { ...out, kind: 'absent' };
  const reg = parseWorkWindow(registered);
  if (!reg) return { ...out, kind: flag ? 'ok' : 'unknown', manual: flag, registered };
  out.registered = registered;
  const seen = vnMinutes(a.firstSeenAt) ?? (isPreRegistered(a) ? null : vnMinutes(a.checkInTime));
  const reasons: string[] = [];
  // Full time / cả ngày: giờ bắt đầu tính từ lúc tài xế nhắn online, không tính muộn (chỉ xét off sớm)
  const fullDay = /cả ngày|ca ngay|toàn ca|full/i.test(registered);
  if (seen != null) out.seenMin = seen;
  if (seen != null && !fullDay) {
    const late = seen - reg.startMin;
    if (late > TIMING_LATE_MIN) { out.lateMin = late; reasons.push(`Đăng ký ${minLabel(reg.startMin)}, ${minLabel(seen)} mới báo online`); }
  }
  let outMin = vnMinutes(a.checkOutTime);
  if (outMin != null && a.status === 'off_duty') {
    const cur = parseWorkWindow(a.timeRange) || reg;
    if (cur.endMin > 1440 && outMin < cur.startMin) outMin += 1440;
    out.outMin = outMin;
    const early = cur.endMin - outMin;
    if (!isAutoOffline(a) && early > TIMING_EARLY_MIN) { out.earlyMin = early; reasons.push(`Off ${minLabel(outMin)}, sớm hơn ${minLabel(cur.endMin)}`); }
  }
  if (flag) return { ...out, kind: 'ok', manual: flag };
  if (reasons.length) return { ...out, kind: 'wrong', reason: reasons.join('; ') };
  return { ...out, kind: 'ok' };
}

/**
 * Tổng hợp giờ giấc 1 tài xế qua nhiều ngày. days: các ngày cũ -> mới.
 * Chuỗi sai giờ: số ngày ĐI LÀM sai giờ liền nhau gần nhất (ngày nghỉ / không điểm danh không tính, không cắt chuỗi);
 * hôm nay chỉ tính khi đã sai (ca chưa xong).
 */
export function timingSummary(days: DayTiming[], today: string) {
  const worked = days.filter(d => d.kind === 'ok' || d.kind === 'wrong' || d.kind === 'unknown');
  const wrong = days.filter(d => d.kind === 'wrong');
  const judged = days.filter(d => d.kind === 'ok' || d.kind === 'wrong');
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i];
    if (d.date > today) continue;
    if (d.kind === 'wrong') streak++;
    else if (d.kind === 'ok' && d.date < today) break;
  }
  const lates = days.filter(d => d.lateMin).map(d => d.lateMin!);
  return {
    worked: worked.length,
    leave: days.filter(d => d.kind === 'leave').length,
    absent: days.filter(d => d.kind === 'absent' || (d.kind === 'none' && d.date < today)).length,
    wrong: wrong.length,
    streak,
    onTimeRate: judged.length ? Math.round((100 * (judged.length - wrong.length)) / judged.length) : null,
    avgLate: lates.length ? Math.round(lates.reduce((s, x) => s + x, 0) / lates.length) : 0,
  };
}
