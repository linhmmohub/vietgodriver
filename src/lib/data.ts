import { useEffect, useState } from 'react';
import {
  collection, doc, onSnapshot, query, where, setDoc, updateDoc, deleteDoc, addDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  COL, type Attendance, type AttendanceEvent, type Driver, type Expense, type DayStatus, attendanceDocId, digits, ZALO_BIND_FIELDS, EXEMPT_FIELDS,
} from '../../shared/model';
import type { Me } from './session';

function useCollection<T>(make: () => ReturnType<typeof query> | ReturnType<typeof collection> | null, deps: unknown[]) {
  const [rows, setRows] = useState<T[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const ref = make();
    if (!ref) return;
    setReady(false);
    return onSnapshot(ref as any, (snap: any) => {
      setRows(snap.docs.map((d: any) => ({ ...d.data(), id: d.id })));
      setReady(true); setError(null);
    }, (e: any) => { setError(e.message); setReady(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { rows, ready, error };
}

export const useDrivers = () => useCollection<Driver>(() => collection(db, COL.drivers), []);
export const useAttendance = (date: string) =>
  useCollection<Attendance>(() => query(collection(db, COL.attendance), where('date', '==', date)), [date]);
export const useAttendanceRange = (dates: string[]) =>
  useCollection<Attendance>(() => dates.length ? query(collection(db, COL.attendance), where('date', 'in', dates.slice(0, 30))) : null, [dates.join()]);
export const useEvents = (date: string) =>
  useCollection<AttendanceEvent>(() => query(collection(db, COL.events), where('date', '==', date)), [date]);
export const useDriverAttendance = (driverId: string) =>
  useCollection<Attendance>(() => query(collection(db, COL.attendance), where('driverId', '==', driverId)), [driverId]);
export const useExpenses = () => useCollection<Expense>(() => collection(db, COL.expenses), []);

export function useBotStatus() {
  const [s, setS] = useState<any>(null);
  useEffect(() => onSnapshot(doc(db, COL.botStatus, 'main'), d => setS(d.exists() ? d.data() : null), () => setS(null)), []);
  return s;
}

const nowIso = () => new Date().toISOString();

async function audit(me: Me, actionType: string, description: string, targetName?: string) {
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

export async function saveExpense(me: Me, e: Partial<Expense> & { id?: string }) {
  const id = e.id || doc(collection(db, COL.expenses)).id;
  await setDoc(doc(db, COL.expenses, id), { ...e, id, amount: Number(e.amount) || 0, createdAt: e.createdAt || nowIso() }, { merge: true });
  await audit(me, e.id ? 'EXPENSE_UPDATE' : 'EXPENSE_CREATE', `${e.id ? 'Sửa' : 'Thêm'} khoản chi ${e.title}: ${e.amount}`);
}
export async function deleteExpense(me: Me, e: Expense) {
  await deleteDoc(doc(db, COL.expenses, e.id));
  await audit(me, 'EXPENSE_DELETE', `Xoá khoản chi ${e.title}`);
}
