// Duyệt hồ sơ tài xế, giữ đúng cách web cũ làm:
// Quản lý (manager) không ghi thẳng vào hồ sơ. Mỗi lần thêm mới / sửa tạo một yêu cầu trong
// driver_change_requests (type driver_create | driver_update, status pending, kèm bản hồ sơ đầy đủ).
// Chỉ Quản trị (admin) được Duyệt / Từ chối. Duyệt mới ghi vào drivers và ghi nhật ký.
import type { Firestore } from 'firebase-admin/firestore';
import { COL, digits, type Driver, type Role } from '../../shared/model.js';
import { HttpError } from './http.js';

export type Who = { uid: string; role: Role; name: string };

/** Các trường quản lý không được tự đặt: hệ thống / quản trị quyết định. */
const PROTECTED = new Set([
  'id', 'approvalStatus', 'approvedBy', 'approvedAt', 'rejectionReason', 'updatedAt', 'updatedBy',
  'resignedAt', 'resignedReason', 'previousWorkingType', 'rehiredAt',
  'zaloUserId', 'zaloBoundName', 'zaloBoundAt', 'zaloUnboundAt', 'zaloUnboundBy',
  'attendanceExempt', 'exemptAt', 'exemptBy', 'exemptReason',
]);

function clean(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input || {})) {
    if (PROTECTED.has(k) || v === undefined) continue;
    out[k] = v;
  }
  // Quản lý không tự cho nghỉ việc qua form: việc đó là nút riêng của quản trị.
  if (out.workingType === 'resigned') delete out.workingType;
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function audit(db: Firestore, who: Who, actionLabel: string, description: string, targetName: string, now: string) {
  const ref = db.collection(COL.audit).doc();
  await ref.set({
    id: ref.id, timestamp: now, username: who.uid, displayName: who.name, role: who.role,
    actionType: 'DRIVER_UPDATE', actionLabel, description, targetName,
  });
}

const label = (d: Partial<Driver>) => `${d.name || ''}${d.code ? ` (${d.code})` : ''}`;

/** Quản lý gửi yêu cầu thêm / sửa tài xế. Hồ sơ thật chưa đổi cho tới khi quản trị duyệt. */
export async function submitDriverRequest(db: Firestore, who: Who, body: any, now = new Date()) {
  const isNew = !!body?.isNew;
  const input = clean(body?.driver || {});
  const name = String(input.name ?? '').trim();
  const phone = digits(input.phone);
  if (!name) throw new HttpError(400, 'bad_name', 'Nhập họ tên.');
  if (phone.length < 9) throw new HttpError(400, 'bad_phone', 'Số điện thoại chưa đúng.');
  input.name = name; input.phone = phone;

  const drivers = db.collection(COL.drivers);
  let id: string;
  let current: Record<string, unknown> | null = null;
  if (isNew) {
    id = drivers.doc().id;
  } else {
    id = String(body?.driver?.id || '');
    if (!id) throw new HttpError(400, 'bad_id');
    const snap = await drivers.doc(id).get();
    if (!snap.exists) throw new HttpError(404, 'not_found', 'Không tìm thấy hồ sơ tài xế.');
    current = snap.data() as Record<string, unknown>;
  }

  const changes: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) if (!current || !same(current[k], v)) changes[k] = v;
  if (!isNew && Object.keys(changes).length === 0) throw new HttpError(400, 'no_changes', 'Không có gì thay đổi.');

  const t = now.toISOString();
  const driver = { ...(current || {}), ...input, id, approvalStatus: isNew ? 'pending' : (current!.approvalStatus ?? 'approved') };
  const ref = db.collection(COL.changeRequests).doc(`driver_change_${id}_${now.getTime()}`);
  await ref.set({
    id: ref.id,
    type: isNew ? 'driver_create' : 'driver_update',
    status: 'pending',
    driver,
    changes,
    submittedBy: { id: who.uid, username: who.uid, displayName: who.name },
    createdAt: t,
  });
  await audit(db, who, 'Gửi yêu cầu duyệt thay đổi',
    `${who.name} gửi yêu cầu ${isNew ? 'tạo' : 'chỉnh sửa'} hồ sơ ${label(driver as Partial<Driver>)} chờ Quản trị duyệt.`, label(driver as Partial<Driver>), t);
  return { id: ref.id };
}

/** Danh sách yêu cầu: quản trị thấy mọi yêu cầu chờ duyệt, quản lý thấy yêu cầu của mình. Kèm 20 yêu cầu đã xử lý gần nhất. */
export async function listDriverRequests(db: Firestore, who: Who) {
  const col = db.collection(COL.changeRequests);
  const [pendingSnap, recentSnap] = await Promise.all([
    col.where('status', '==', 'pending').get(),
    col.orderBy('createdAt', 'desc').limit(40).get(),
  ]);
  const mine = (r: any) => who.role === 'admin' || r.submittedBy?.id === who.uid;
  const pending = pendingSnap.docs.map(d => ({ ...d.data(), id: d.id }) as any).filter(mine)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const recent = recentSnap.docs.map(d => ({ ...d.data(), id: d.id }) as any)
    .filter(r => r.status !== 'pending' && mine(r)).slice(0, 20);
  return { pending, recent };
}

/** Quản trị duyệt / từ chối một yêu cầu. Duyệt thì áp dụng vào hồ sơ thật. */
export async function reviewDriverRequest(db: Firestore, who: Who, body: any, now = new Date()) {
  const decision = body?.decision === 'approved' ? 'approved' : body?.decision === 'rejected' ? 'rejected' : null;
  if (!decision) throw new HttpError(400, 'bad_decision');
  const note = String(body?.note || '').slice(0, 300);
  const t = now.toISOString();
  const reqRef = db.collection(COL.changeRequests).doc(String(body?.id || ''));
  const reviewer = { id: who.uid, username: who.uid, displayName: who.name };

  const req = await db.runTransaction(async tx => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw new HttpError(404, 'not_found', 'Không tìm thấy yêu cầu.');
    const r = snap.data() as any;
    if (r.status !== 'pending') throw new HttpError(409, 'already_reviewed', 'Yêu cầu này đã được xử lý.');
    const driverId = String(r.driver?.id || '');
    if (decision === 'approved') {
      if (!driverId) throw new HttpError(400, 'bad_request_data', 'Yêu cầu thiếu mã hồ sơ.');
      const dRef = db.collection(COL.drivers).doc(driverId);
      const dSnap = await tx.get(dRef);
      if (r.type === 'driver_create') {
        const base = dSnap.exists ? {} : r.driver;
        tx.set(dRef, { ...base, ...(r.changes || {}), id: driverId, approvalStatus: 'approved', approvedBy: who.name, approvedAt: t, updatedAt: t }, { merge: true });
      } else {
        if (!dSnap.exists) throw new HttpError(409, 'driver_missing', 'Hồ sơ tài xế không còn, không áp dụng được.');
        const { id: _i, ...snapshot } = r.driver || {};
        const patch = r.changes && Object.keys(r.changes).length ? r.changes : snapshot; // yêu cầu cũ chỉ có bản hồ sơ đầy đủ
        tx.set(dRef, { ...patch, updatedAt: t }, { merge: true });
      }
    }
    tx.update(reqRef, { status: decision, reviewedAt: t, reviewedBy: reviewer, ...(note ? { reviewNote: note } : {}) });
    return r;
  });

  const what = req.type === 'driver_create' ? 'tạo' : 'chỉnh sửa';
  await audit(db, who, decision === 'approved' ? 'Duyệt yêu cầu thay đổi' : 'Từ chối yêu cầu thay đổi',
    `${who.name} ${decision === 'approved' ? 'đã duyệt' : 'đã từ chối'} yêu cầu ${what} hồ sơ ${label(req.driver || {})} của ${req.submittedBy?.displayName || 'quản lý'}${note ? `: ${note}` : ''}.`,
    label(req.driver || {}), t);
  return { ok: true };
}

/** Hồ sơ đang ở trạng thái "Chờ duyệt" ngay trong drivers (dữ liệu cũ): quản trị duyệt hoặc từ chối. */
export async function reviewPendingDriver(db: Firestore, who: Who, body: any, now = new Date()) {
  const decision = body?.decision === 'approved' ? 'approved' : body?.decision === 'rejected' ? 'rejected' : null;
  if (!decision) throw new HttpError(400, 'bad_decision');
  const note = String(body?.note || '').slice(0, 300);
  const t = now.toISOString();
  const ref = db.collection(COL.drivers).doc(String(body?.driverId || ''));
  const d = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'not_found', 'Không tìm thấy hồ sơ.');
    const cur = snap.data() as Driver;
    if (cur.approvalStatus !== 'pending') throw new HttpError(409, 'not_pending', 'Hồ sơ này không còn chờ duyệt.');
    tx.update(ref, decision === 'approved'
      ? { approvalStatus: 'approved', approvedBy: who.name, approvedAt: t, rejectionReason: null, updatedAt: t }
      : { approvalStatus: 'rejected', rejectionReason: note || 'Không duyệt', approvedBy: who.name, approvedAt: t, updatedAt: t });
    return cur;
  });
  await audit(db, who, decision === 'approved' ? 'Phê duyệt tài xế' : 'Từ chối tài xế',
    `${who.name} ${decision === 'approved' ? 'phê duyệt chính thức' : 'từ chối'} hồ sơ ${label(d)}${note ? `: ${note}` : ''}.`, label(d), t);
  return { ok: true };
}
