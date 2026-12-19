import { useEffect, useState } from 'react';
import {
  collection, doc, onSnapshot, query, where, setDoc, updateDoc, deleteDoc, addDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { friendlyError } from './errors';
import {
  COL, type Attendance, type AttendanceEvent, type Driver, type Expense, type DayStatus, type TimingFlagType, type OpsSettings, DEFAULT_OPS_SETTINGS, validWorkHours, type SurgeSettings, DEFAULT_SURGE_SETTINGS, surgeSettingsError, surgePct, attendanceDocId, digits, ZALO_BIND_FIELDS, EXEMPT_FIELDS, TIMING_FLAG_LABEL,
} from '../../shared/model';
import type { Me } from './session';

/**
 * Lắng nghe Firestore DÙNG CHUNG: cùng một truy vấn chỉ mở 1 kết nối cho cả web (nhiều trang / nhiều thành phần),
 * và giữ thêm 10 phút sau khi rời trang. Chuyển qua lại giữa các trang không phải đọc lại từ đầu
 * (mỗi lần đọc lại cả danh sách tốn hạn mức miễn phí của Firebase).
 */
type Shared = { rows: any[]; ready: boolean; error: string | null; subs: Set<() => void>; unsub?: () => void; timer?: ReturnType<typeof setTimeout> };
const shared = new Map<string, Shared>();
const lastErrors = new Map<string, string>();
const KEEP_MS = 10 * 60_000;

function subscribeShared(key: string, make: () => any, onChange: () => void): () => void {
  let s = shared.get(key);
  if (!s) {
    s = { rows: [], ready: false, error: null, subs: new Set() };
    shared.set(key, s);
    const entry = s;
    entry.unsub = onSnapshot(make(), (snap: any) => {
      entry.rows = snap.docs ? snap.docs.map((d: any) => ({ ...d.data(), id: d.id })) : (snap.exists() ? [{ ...snap.data(), id: snap.id }] : []);
      entry.ready = true; entry.error = null; lastErrors.delete(key);
      entry.subs.forEach(f => f());
    }, (e: any) => {
      entry.error = friendlyError(e); entry.ready = true; lastErrors.set(key, entry.error);
      entry.subs.forEach(f => f());
      // lỗi (hết hạn mức, mất quyền): bỏ kết nối để lần sau mở lại được
      entry.unsub?.(); shared.delete(key);
    });
  }
  const entry = s;
  if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
  entry.subs.add(onChange);
  return () => {
    entry.subs.delete(onChange);
    if (!entry.subs.size && shared.get(key) === entry) {
      entry.timer = setTimeout(() => { if (!entry.subs.size) { entry.unsub?.(); shared.delete(key); } }, KEEP_MS);
    }
  };
}

export function useShared<T>(key: string | null, make: () => any) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!key) return;
    return subscribeShared(key, make, () => force(n => n + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const s = key ? shared.get(key) : undefined;
  return { rows: (s?.rows || []) as T[], ready: key ? (!!s?.ready || lastErrors.has(key)) : true, error: s?.error ?? (key ? lastErrors.get(key) ?? null : null) };
}

export const useDrivers = () => useShared<Driver>('drivers', () => collection(db, COL.drivers));
export const useAttendance = (date: string) =>
  useShared<Attendance>(`att:${date}`, () => query(collection(db, COL.attendance), where('date', '==', date)));
export const useAttendanceRange = (dates: string[]) =>
  useShared<Attendance>(dates.length ? `attr:${dates.slice(0, 30).join()}` : null, () => query(collection(db, COL.attendance), where('date', 'in', dates.slice(0, 30))));
export const useEvents = (date: string) =>
  useShared<AttendanceEvent>(`ev:${date}`, () => query(collection(db, COL.events), where('date', '==', date)));
export const useDriverAttendance = (driverId: string) =>
  useShared<Attendance>(driverId ? `attd:${driverId}` : null, () => query(collection(db, COL.attendance), where('driverId', '==', driverId)));
export const useExpenses = () => useShared<Expense>('expenses', () => collection(db, COL.expenses));

export function useBotStatus() {
  const { rows, ready } = useShared<any>('bot_status', () => doc(db, COL.botStatus, 'main'));
  return ready ? rows[0] || null : null;
}

const nowIso = () => new Date().toISOString();

export async function audit(me: Me, actionType: string, description: string, targetName?: string) {
  await addDoc(collection(db, COL.audit), {
    timestamp: nowIso(), username: me.uid, displayName: me.name, role: me.role, actionType, actionLabel: actionType, description, targetName: targetName || '',
  }).catch(() => undefined);
}

export function nextDriverCode(drivers: Driver[]) {
  const max = drivers.reduce((m, d) => Math.max(m, parseInt(String(d.code || '').replace(/\D/g, ''), 10) || 0), 0);
  return 'TX-' + String(max + 1).padStart(3, '0');
}

/** Lưu tài xế: chỉ ghi các trường có trong form (merge), không làm mất trường cũ. */
export async function saveDriver(me: Me, d: Partial<Driver> & { id?: string }, isNew: boolean) {
  const id = d.id || doc(collection(db, COL.drivers)).id;
  const data: Record<string, unknown> = { ...d, id, phone: digits(d.phone), updatedAt: nowIso() };
  // Gắn Zalo do bot và nút "Gỡ gắn Zalo" quản lý; form mở từ trước không được ghi đè.
  for (const k of ZALO_BIND_FIELDS) delete data[k];
  for (const k of EXEMPT_FIELDS) delete data[k];
  await setDoc(doc(db, COL.drivers, id), data, { merge: true });
  await audit(me, isNew ? 'DRIVER_CREATE' : 'DRIVER_UPDATE', `${isNew ? 'Thêm' : 'Sửa'} tài xế ${d.name}`, d.name);
  return id;
}

/** Không bao giờ xoá hồ sơ: chỉ đổi sang "Đã nghỉ việc" (ẩn khỏi điểm danh và bot), có thể cho đi làm lại. */
export async function setResigned(me: Me, d: Driver, resigned: boolean, reason = '') {
  const t = nowIso();
  const patch: Record<string, unknown> = resigned
    ? { workingType: 'resigned', previousWorkingType: d.workingType && d.workingType !== 'resigned' ? d.workingType : 'fulltime', resignedAt: t, resignedReason: reason, updatedAt: t }
    : { workingType: (d as any).previousWorkingType || 'fulltime', rehiredAt: t, updatedAt: t };
  await updateDoc(doc(db, COL.drivers, d.id), patch);
  await audit(me, 'DRIVER_UPDATE', resigned ? `Cho nghỉ việc ${d.name}${reason ? ': ' + reason : ''}` : `Cho đi làm lại ${d.name}`, d.name);
}

/** Quản lý đổi trạng thái / khoá nhận đơn trên web. Bot sẽ nhận lại thay đổi này. */
export async function setAttendance(me: Me, driver: Driver, date: string, patch: Partial<Attendance>, existing?: Attendance) {
  const id = attendanceDocId(date, driver.id);
  const t = nowIso();
  const base: Partial<Attendance> = existing ? {} : {
    id, driverId: driver.id, driverCode: driver.code || '', driverName: driver.name, driverPhone: digits(driver.phone),
    licensePlate: driver.licensePlate || '', workingType: driver.workingType || 'fulltime', date, shift: 'flexible', source: 'web',
  };
  const next: Partial<Attendance> = { ...base, ...patch, updatedAt: t, updatedBy: me.name };
  if (patch.status === 'on_duty' && !existing?.checkInTime) next.checkInTime = t;
  if (patch.status === 'off_duty' && !existing?.checkOutTime) next.checkOutTime = t;
  if ('dispatchLocked' in patch) { next.lockChangedAt = t; next.lockChangedBy = me.name; }
  if (existing) await updateDoc(doc(db, COL.attendance, id), next as any);
  else await setDoc(doc(db, COL.attendance, id), next);

  const status = (patch.status || existing?.status || 'standby') as DayStatus;
  const ev: AttendanceEvent = {
    id: `web_${id}_${Date.now()}`, driverId: driver.id, driverCode: driver.code || '', driverName: driver.name, date,
    eventType: 'dispatchLocked' in patch ? (patch.dispatchLocked ? 'lock' : 'unlock')
      : status === 'on_duty' ? 'check_in' : status === 'off_duty' ? 'check_out' : 'status_update',
    status, occurredAt: t, note: patch.note || patch.lockReason || '', recordedBy: 'dispatcher', actor: me.name,
  };
  await setDoc(doc(db, COL.events, ev.id), ev);
}

/** [Giờ giấc] Quản lý đánh dấu sai giờ / đúng giờ cho 1 ngày (type rỗng = bỏ đánh dấu). Bot nhận về để đếm 3 ngày sai liên tiếp. */
export async function setTimingFlag(me: Me, a: Attendance, type: TimingFlagType | '', note = '') {
  const t = nowIso();
  const flag = type ? { type, note: note.trim().slice(0, 200), by: me.name, at: t } : null;
  // botSyncedAt = updatedAt: chỉ đổi đánh dấu, không chặn trạng thái bot gửi lên sau đó (khác với sửa trạng thái / khoá)
  await updateDoc(doc(db, COL.attendance, a.id), { timingFlag: flag, updatedAt: t, updatedBy: me.name, botSyncedAt: t } as any);
  await audit(me, 'TIMING_FLAG', `${a.driverName} ngày ${a.date}: ${type ? TIMING_FLAG_LABEL[type] : 'bỏ đánh dấu giờ giấc'}${note ? ' - ' + note : ''}`, a.driverName);
}

/** [Giờ hoạt động] Cài đặt chung (giờ hoạt động VietGo). Chưa đặt / không đọc được -> mặc định 6h - 23h59. */
export function useOpsSettings(): OpsSettings & SurgeSettings & { ready: boolean; error: string | null } {
  const { rows, ready, error } = useShared<OpsSettings>('ops_settings', () => doc(db, COL.settings, 'main'));
  return { ...DEFAULT_OPS_SETTINGS, ...DEFAULT_SURGE_SETTINGS, ...(rows[0] || {}), ready, error };
}
/** [Mưa] Bật / tắt trời mưa. Bật: bot báo @All 3 nhóm (trong ~2 phút). Tắt: không báo. */
export async function setRainOn(me: Me, on: boolean, multiplier: number) {
  const err = surgeSettingsError({ rainMultiplier: multiplier });
  if (err) throw new Error(err);
  const t = nowIso();
  await setDoc(doc(db, COL.settings, 'main'), { rainOn: on, rainMultiplier: Number(multiplier), ...(on ? { rainOnAt: t } : {}), updatedAt: t, updatedBy: me.name }, { merge: true });
  await audit(me, 'SETTINGS_UPDATE', on ? `BẬT trời mưa: giá x${multiplier} (tăng ${surgePct(multiplier)})` : 'TẮT trời mưa');
}
/** [Mưa - giờ đêm - thanh tra] Lưu hệ số giá và khung giờ (không đổi trạng thái bật mưa). */
export async function saveSurgeSettings(me: Me, x: Omit<SurgeSettings, 'rainOn' | 'rainOnAt'>) {
  const v = { ...x, rainMultiplier: Number(x.rainMultiplier), nightMultiplier: Number(x.nightMultiplier), nightNoticeMin: Number(x.nightNoticeMin), inspectWindows: String(x.inspectWindows).replace(/\s+/g, '') };
  const err = surgeSettingsError(v);
  if (err) throw new Error(err);
  await setDoc(doc(db, COL.settings, 'main'), { ...v, updatedAt: nowIso(), updatedBy: me.name }, { merge: true });
  await audit(me, 'SETTINGS_UPDATE', `Cài giá mưa x${v.rainMultiplier}; giờ đêm ${v.nightOn ? `${v.nightStart}-${v.nightEnd} x${v.nightMultiplier}, báo trước ${v.nightNoticeMin} phút` : 'tắt'}; thanh tra ${v.inspectOn ? v.inspectWindows : 'tắt'}`);
}
export async function saveWorkHours(me: Me, workStart: string, workEnd: string) {
  if (!validWorkHours(workStart, workEnd)) throw new Error('Giờ không hợp lệ: giờ kết thúc phải sau giờ bắt đầu (VD 06:00 đến 23:59).');
  await setDoc(doc(db, COL.settings, 'main'), { workStart, workEnd, updatedAt: nowIso(), updatedBy: me.name }, { merge: true });
  await audit(me, 'SETTINGS_UPDATE', `Đổi giờ hoạt động VietGo: ${workStart} - ${workEnd}`);
}

export async function saveExpense(me: Me, e: Partial<Expense> & { id?: string }) {
  const id = e.id || doc(collection(db, COL.expenses)).id;
  await setDoc(doc(db, COL.expenses, id), { ...e, id, amount: Number(e.amount) || 0, createdAt: e.createdAt || nowIso() }, { merge: true });
  await audit(me, e.id ? 'EXPENSE_UPDATE' : 'EXPENSE_CREATE', `${e.id ? 'Sửa' : 'Thêm'} khoản chi ${e.title}: ${e.amount}`);
}
export async function deleteExpense(me: Me, e: Expense) {
  await deleteDoc(doc(db, COL.expenses, e.id));
  await audit(me, 'EXPENSE_DELETE', `Xoá khoản chi ${e.title}`);
}
