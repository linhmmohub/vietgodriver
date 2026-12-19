import { createHash, randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import {
  COL, type Attendance, type AttendanceEvent, type BotRecord, type Driver, type Role, type OpsSettings,
  DEFAULT_OPS_SETTINGS, validWorkHours, surgeForBot, botRecordToAttendance, driverForBot, isActiveDriver, matchDriver, vnToday, addDays, digits,
} from '../../shared/model.js';
import { HttpError, hashPassword, verifyPassword } from './http.js';

export async function loadDrivers(db: Firestore): Promise<Driver[]> {
  const snap = await db.collection(COL.drivers).get();
  return snap.docs.map(d => ({ ...(d.data() as Driver), id: d.id }));
}

/** Danh sách tài xế giữ tạm 2 phút trong máy chủ web (bot gửi điểm danh liên tục, không cần đọc lại cả danh sách mỗi lần). */
let driversCache: { at: number; list: Driver[] } | null = null;
async function loadDriversCached(db: Firestore, maxAgeMs = 120_000): Promise<Driver[]> {
  if (driversCache && Date.now() - driversCache.at < maxAgeMs) return driversCache.list;
  const list = await loadDrivers(db);
  driversCache = { at: Date.now(), list };
  return list;
}

export async function activeDriversForBot(db: Firestore) {
  const all = await loadDrivers(db);
  return all.filter(isActiveDriver).map(driverForBot).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

/** Tài xế đã nghỉ / thu hồi / chưa duyệt: bot phải ẩn khỏi điểm danh (không xoá). */
export async function inactiveDriversForBot(db: Firestore) {
  return inactiveOf(await loadDrivers(db));
}
const inactiveOf = (all: Driver[]) =>
  all.filter(d => d.name && !isActiveDriver(d)).map(d => ({ id: d.id, name: d.name, phone: String(d.phone || '').replace(/\D/g, ''), reason: d.isRevoked ? 'revoked' : d.approvalStatus === 'pending' ? 'pending' : 'resigned' }));

/** Mốc thay đổi mới nhất của danh sách tài xế (1 lượt đọc). Mọi chỗ ghi hồ sơ tài xế đều đặt updatedAt. */
export async function driversVersion(db: Firestore): Promise<string> {
  const snap = await db.collection(COL.drivers).orderBy('updatedAt', 'desc').limit(1).get();
  return snap.empty ? '' : String(snap.docs[0].get('updatedAt') || '');
}

/** Cả danh sách cho bot, đọc Firestore 1 lần (trước đây đọc 2 lần), kèm mốc thay đổi. */
export async function driversForBot(db: Firestore) {
  const all = await loadDrivers(db);
  driversCache = { at: Date.now(), list: all };
  const data = all.filter(isActiveDriver).map(driverForBot).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const version = all.reduce((m, d) => (d.updatedAt && d.updatedAt > m ? d.updatedAt : m), '');
  return { data, count: data.length, inactive: inactiveOf(all), version };
}

const BOT_FIELDS: (keyof Attendance)[] = [
  'status', 'checkInTime', 'checkOutTime', 'timeRange', 'late', 'lateMinutes', 'dispatchLocked', 'note', 'shift',
  'registeredRange', 'firstSeenAt', 'preRegistered', 'autoOffline', 'timingAdviceAt',
];
const fingerprint = (a: Partial<Attendance>) =>
  createHash('sha1').update(JSON.stringify(BOT_FIELDS.map(k => a[k] ?? null))).digest('hex').slice(0, 16);

export type SyncResult = { id: string; result: 'written' | 'unchanged' | 'no_driver' | 'invalid' };

/**
 * Nhận bản ghi điểm danh từ bot và ghi vào driver_attendance.
 * - Gửi lại nhiều lần không ghi trùng (so dấu vân tay nội dung).
 * - Quản lý sửa trên web thì bản sửa được giữ cho tới khi bản ghi trong bot đổi tiếp
 *   (bot luôn lấy thay đổi từ web về trước khi gửi lên, xem webChangesSince).
 */
export async function syncBotRecords(db: Firestore, records: BotRecord[], now = new Date()): Promise<SyncResult[]> {
  if (!Array.isArray(records)) throw new HttpError(400, 'records_required');
  if (records.length > 500) throw new HttpError(413, 'too_many_records');
  if (!records.length) return []; // lượt báo "còn sống": không đọc danh sách tài xế (tiết kiệm hạn mức)
  let drivers = await loadDriversCached(db);
  let fresh = false;
  const nowIso = now.toISOString();
  const results: SyncResult[] = [];

  for (const rec of records) {
    if (!rec || typeof rec !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date || '') || !rec.id) {
      results.push({ id: String(rec?.id ?? ''), result: 'invalid' }); continue;
    }
    let driver = matchDriver(rec, drivers);
    if (!driver && !fresh) { drivers = await loadDriversCached(db, 0); fresh = true; driver = matchDriver(rec, drivers); } // tài xế vừa thêm trên web
    if (!driver) { results.push({ id: rec.id, result: 'no_driver' }); continue; }

    const next = botRecordToAttendance(rec, driver, nowIso);
    const fp = fingerprint(next);
    const ref = db.collection(COL.attendance).doc(next.id);

    const outcome = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? (snap.data() as Attendance & { botFingerprint?: string }) : undefined;
      if (prev?.botFingerprint === fp) return 'unchanged' as const;
      const merged: Record<string, unknown> = { ...next, botFingerprint: fp, botSyncedAt: nowIso };
      if (!next.checkOutTime) merged.checkOutTime = null;
      // Quản lý vừa sửa trên web mà bot chưa nhận: giữ trạng thái/khoá của web, bot sẽ nhận và áp dụng ở lượt này.
      const webEditPending = !!prev && !!prev.updatedBy && prev.updatedBy !== 'bot' &&
        (!(prev as any).botSyncedAt || prev.updatedAt > (prev as any).botSyncedAt);
      if (webEditPending) {
        for (const k of ['status', 'dispatchLocked', 'lockReason', 'lockChangedAt', 'lockChangedBy', 'updatedAt', 'updatedBy', 'note'] as const) delete merged[k];
        next.status = prev!.status; next.dispatchLocked = prev!.dispatchLocked;
      }
      tx.set(ref, merged, { merge: true });

      const statusChanged = !prev || prev.status !== next.status;
      const lockChanged = !!prev?.dispatchLocked !== !!next.dispatchLocked;
      if (statusChanged || lockChanged) {
        const ev: AttendanceEvent = {
          id: `bot_${rec.id}_${fp}`,
          driverId: driver.id, driverCode: driver.code || '', driverName: driver.name, date: rec.date,
          eventType: lockChanged ? (next.dispatchLocked ? 'lock' : 'unlock')
            : next.status === 'off_duty' ? 'check_out' : next.status === 'on_duty' ? 'check_in' : 'status_update',
          status: next.status, occurredAt: nowIso, note: next.note || '', recordedBy: 'bot', actor: rec.zaloSenderName || 'Bot Zalo',
        };
        tx.set(db.collection(COL.events).doc(ev.id), ev);
      }
      return 'written' as const;
    });
    results.push({ id: rec.id, result: outcome });
  }
  return results;
}

/* ---------------- Gắn Zalo với tài xế (chống điểm danh hộ) ---------------- */

export interface ZaloEvent {
  id: string;            // id do bot đặt, gửi lại nhiều lần không ghi trùng
  type: 'bind' | 'rejected';
  driverId: string;
  driverPhone?: string;
  zaloUserId: string;
  zaloName?: string;
  at?: string;           // ISO lúc tài xế nhắn
  reason?: string;       // rejected: code_of_other | sender_bound_to_other
  otherDriverName?: string;
  message?: string;
  groupName?: string;
}
export type ZaloResult = { id: string; result: 'bound' | 'already' | 'conflict' | 'logged' | 'no_driver' | 'invalid'; boundTo?: string; boundDriverName?: string };

export async function applyZaloEvents(db: Firestore, events: ZaloEvent[], now = new Date()): Promise<ZaloResult[]> {
  if (!Array.isArray(events)) return [];
  const out: ZaloResult[] = [];
  const nowIso = now.toISOString();
  let drivers: Driver[] | null = null;
  for (const ev of events.slice(0, 100)) {
    const id = String(ev?.id || '').replace(/[^\w.-]/g, '').slice(0, 120);
    const uid = String(ev?.zaloUserId || '').slice(0, 80);
    if (!id || !uid || !ev.driverId || (ev.type !== 'bind' && ev.type !== 'rejected')) { out.push({ id, result: 'invalid' }); continue; }
    drivers ??= await loadDriversCached(db, 30_000);
    const phone = digits(ev.driverPhone);
    const driver = drivers.find(d => d.id === ev.driverId) || (phone ? drivers.find(d => digits(d.phone) === phone) : undefined);
    if (!driver) { out.push({ id, result: 'no_driver' }); continue; }
    const at = ev.at && !Number.isNaN(Date.parse(ev.at)) ? new Date(ev.at).toISOString() : nowIso;
    const zaloName = String(ev.zaloName || '').slice(0, 80);
    const date = vnToday(new Date(at));

    if (ev.type === 'rejected') {
      const why = ev.reason === 'duplicate_code'
        ? `Mã điểm danh trùng nhiều tài xế (${ev.otherDriverName || ''}), chưa gắn được Zalo "${zaloName}". Quản trị kiểm tra lại số điện thoại`
        : ev.reason === 'sender_bound_to_other'
        ? `Zalo "${zaloName}" (đã gắn với ${ev.otherDriverName || 'tài xế khác'}) dùng mã của ${driver.name}`
        : `Zalo "${zaloName}" dùng mã của ${driver.name} nhưng không phải Zalo đã gắn`;
      const e: AttendanceEvent = {
        id: `rej_${id}`, driverId: driver.id, driverCode: driver.code || '', driverName: driver.name, date,
        eventType: 'checkin_rejected', occurredAt: at, recordedBy: 'bot', actor: zaloName || 'Zalo lạ',
        note: `${why}. Tin: "${String(ev.message || '').slice(0, 120)}"${ev.groupName ? ' · ' + String(ev.groupName).slice(0, 60) : ''}`,
      };
      await db.collection(COL.events).doc(e.id).set({ ...e, zaloUserId: uid });
      out.push({ id, result: 'logged' }); continue;
    }

    const ref = db.collection(COL.drivers).doc(driver.id);
    const res = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const cur = (snap.data() || {}) as Driver;
      if (cur.zaloUserId) {
        if (cur.zaloUserId === uid) return { result: 'already' as const };
        return { result: 'conflict' as const, boundTo: cur.zaloUserId };
      }
      const other = await tx.get(db.collection(COL.drivers).where('zaloUserId', '==', uid).limit(1));
      if (!other.empty && other.docs[0].id !== driver.id) {
        return { result: 'conflict' as const, boundTo: uid, boundDriverName: String(other.docs[0].get('name') || '') };
      }
      tx.set(ref, { zaloUserId: uid, zaloBoundName: zaloName, zaloBoundAt: at, updatedAt: nowIso }, { merge: true });
      const e: AttendanceEvent = {
        id: `zbind_${id}`, driverId: driver.id, driverCode: driver.code || '', driverName: driver.name, date,
        eventType: 'zalo_bound', occurredAt: at, recordedBy: 'bot', actor: zaloName || 'Zalo',
        note: `Đã gắn Zalo "${zaloName}" cho tài xế ${driver.name} lần đầu. Sai người thì Quản trị gỡ gắn trong hồ sơ tài xế.`,
      };
      tx.set(db.collection(COL.events).doc(e.id), e);
      return { result: 'bound' as const };
    });
    out.push({ id, ...res });
  }
  return out;
}

/** Quản trị đưa tài xế vào / bỏ khỏi danh sách "không làm thường xuyên" (miễn điểm danh bắt buộc). */
export async function setAttendanceExempt(db: Firestore, who: { uid: string; name: string; role: Role }, driverId: string, exempt: boolean, reason = '', now = new Date()) {
  if (!driverId) throw new HttpError(400, 'driver_required');
  const ref = db.collection(COL.drivers).doc(String(driverId));
  const nowIso = now.toISOString();
  const why = String(reason || '').trim().slice(0, 200);
  const d = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'not_found', 'Không tìm thấy tài xế.');
    const cur = snap.data() as Driver;
    tx.set(ref, exempt
      ? { attendanceExempt: true, exemptAt: nowIso, exemptBy: who.name, exemptReason: why, updatedAt: nowIso }
      : { attendanceExempt: false, exemptAt: nowIso, exemptBy: who.name, exemptReason: '', updatedAt: nowIso }, { merge: true });
    const a = db.collection(COL.audit).doc();
    tx.set(a, {
      id: a.id, timestamp: nowIso, username: who.uid, displayName: who.name, role: who.role,
      actionType: 'DRIVER_UPDATE', actionLabel: exempt ? 'Thêm vào DS không làm thường xuyên' : 'Bỏ khỏi DS không làm thường xuyên',
      description: exempt
        ? `${who.name} đưa ${cur.name} vào danh sách không làm thường xuyên (miễn điểm danh)${why ? ': ' + why : ''}`
        : `${who.name} bỏ ${cur.name} khỏi danh sách không làm thường xuyên, từ nay phải điểm danh`,
      targetName: cur.name,
    });
    return cur;
  });
  return { ok: true, driverId: ref.id, name: d.name, attendanceExempt: exempt };
}

/** Quản trị gỡ gắn Zalo (tài xế đổi điện thoại / gắn nhầm). Lần điểm danh tiếp theo sẽ gắn lại. */
export async function unbindZalo(db: Firestore, who: { uid: string; name: string; role: Role }, driverId: string, now = new Date()) {
  if (!driverId) throw new HttpError(400, 'driver_required');
  const ref = db.collection(COL.drivers).doc(String(driverId));
  const nowIso = now.toISOString();
  const d = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'not_found', 'Không tìm thấy tài xế.');
    const cur = snap.data() as Driver;
    tx.set(ref, { zaloUserId: '', zaloBoundName: '', zaloBoundAt: '', zaloUnboundAt: nowIso, zaloUnboundBy: who.name, updatedAt: nowIso }, { merge: true });
    const e: AttendanceEvent = {
      id: `zunbind_${snap.id}_${now.getTime()}`, driverId: snap.id, driverCode: cur.code || '', driverName: cur.name, date: vnToday(now),
      eventType: 'zalo_unbound', occurredAt: nowIso, recordedBy: 'dispatcher', actor: who.name,
      note: `Gỡ gắn Zalo "${cur.zaloBoundName || cur.zaloUserId || ''}". Lần điểm danh tiếp theo sẽ gắn Zalo mới.`,
    };
    tx.set(db.collection(COL.events).doc(e.id), e);
    const a = db.collection(COL.audit).doc();
    tx.set(a, {
      id: a.id, timestamp: nowIso, username: who.uid, displayName: who.name, role: who.role,
      actionType: 'DRIVER_UPDATE', actionLabel: 'Gỡ gắn Zalo', description: `${who.name} gỡ gắn Zalo "${cur.zaloBoundName || ''}" khỏi tài xế ${cur.name}`, targetName: cur.name,
    });
    return cur;
  });
  return { ok: true, driverId: ref.id, name: d.name };
}

/** Thay đổi do quản lý làm trên web (khoá/mở khoá, đổi trạng thái) để bot áp dụng lại. */
/** [Giờ hoạt động] Cài đặt chung cho bot (giờ hoạt động VietGo). 1 lượt đọc. */
export async function opsSettingsForBot(db: Firestore) {
  const snap = await db.collection(COL.settings).doc('main').get();
  const d = (snap.exists ? snap.data() : {}) as Partial<OpsSettings>;
  const workStart = String(d.workStart || DEFAULT_OPS_SETTINGS.workStart), workEnd = String(d.workEnd || DEFAULT_OPS_SETTINGS.workEnd);
  const hours = validWorkHours(workStart, workEnd) ? { workStart, workEnd } : { workStart: DEFAULT_OPS_SETTINGS.workStart, workEnd: DEFAULT_OPS_SETTINGS.workEnd };
  // [Mưa - giờ đêm - thanh tra] gửi kèm cho bot
  return { ...hours, ...surgeForBot(d) };
}

export async function webChangesSince(db: Firestore, sinceIso: string, now = new Date()) {
  const today = vnToday(now);
  // 7 ngày gần nhất: Quản lý có thể đánh dấu sai giờ cho mấy ngày trước (bot dùng để đếm 3 ngày sai liên tiếp)
  const dates = [-7, -6, -5, -4, -3, -2, -1, 0, 1].map(n => addDays(today, n));
  // Có mốc lần trước: chỉ đọc bản ghi đổi sau mốc đó (trước đây đọc lại cả 3 ngày mỗi phút => hết hạn mức Firebase)
  const snap = sinceIso && !Number.isNaN(Date.parse(sinceIso))
    ? await db.collection(COL.attendance).where('updatedAt', '>', sinceIso).limit(500).get()
    : await db.collection(COL.attendance).where('date', 'in', dates).get();
  return snap.docs
    .filter(d => dates.includes(String(d.get('date') || '')))
    .map(d => d.data() as Attendance)
    .filter(a => a.updatedBy && a.updatedBy !== 'bot' && (!sinceIso || a.updatedAt > sinceIso))
    .map(a => ({
      id: a.id, driverId: a.driverId, driverName: a.driverName, driverPhone: a.driverPhone, date: a.date,
      status: a.status, dispatchLocked: !!a.dispatchLocked, note: a.note || '', updatedAt: a.updatedAt, updatedBy: a.updatedBy,
      timingFlag: a.timingFlag || null,
    }));
}

export async function recordHeartbeat(db: Firestore, body: any, now = new Date()) {
  const doc = {
    lastSeenAt: now.toISOString(),
    version: String(body?.version || '').slice(0, 40),
    pendingQueue: Number(body?.pendingQueue) || 0,
    driversLoaded: Number(body?.driversLoaded) || 0,
    zaloConnected: !!body?.zaloConnected,
    lastError: String(body?.lastError || '').slice(0, 300),
  };
  await db.collection(COL.botStatus).doc('main').set(doc, { merge: true });
  return doc;
}

/* ---------------- Tài khoản quản lý ---------------- */

export interface OpsUser {
  id: string; username: string; displayName: string; role: Role; passwordHash: string;
  isActive: boolean; mustChangePassword?: boolean; createdAt: string; lastLogin?: string;
}

const WEAK_DEFAULTS = new Set(['admin123', 'nv123', '123456', 'admin']);
const normUser = (u: string) => String(u || '').trim().toLowerCase();

/**
 * Đăng nhập. Lần đầu, tài khoản cũ (system_users, mật khẩu base64) được chuyển sang ops_users
 * với mật khẩu băm scrypt; mật khẩu mặc định yếu bị bắt đổi ngay.
 */
export async function login(db: Firestore, username: string, password: string, now = new Date()): Promise<OpsUser> {
  const uname = normUser(username);
  if (!uname || !password) throw new HttpError(400, 'missing_credentials', 'Nhập tên đăng nhập và mật khẩu.');
  const users = db.collection(COL.users);
  const found = await users.where('username', '==', uname).limit(1).get();
  let user: OpsUser | undefined = found.empty ? undefined : ({ ...(found.docs[0].data() as OpsUser), id: found.docs[0].id });

  if (!user) {
    const legacy = await db.collection(COL.legacyUsers).where('username', '==', uname).limit(1).get();
    const L = legacy.empty ? undefined : legacy.docs[0].data() as any;
    const legacyOk = L && L.isActive !== false && typeof L.passwordHash === 'string' &&
      Buffer.from(L.passwordHash, 'base64').toString('utf8') === password;
    if (!legacyOk) throw new HttpError(401, 'bad_credentials', 'Sai tên đăng nhập hoặc mật khẩu.');
    const role: Role = L.role === 'super_admin' ? 'admin' : 'manager';
    user = {
      id: legacy.docs[0].id, username: uname, displayName: L.displayName || uname, role,
      passwordHash: hashPassword(password), isActive: true,
      mustChangePassword: WEAK_DEFAULTS.has(password) || password.length < 8, createdAt: now.toISOString(),
    };
    await users.doc(user.id).set(user);
  } else if (!verifyPassword(password, user.passwordHash)) {
    throw new HttpError(401, 'bad_credentials', 'Sai tên đăng nhập hoặc mật khẩu.');
  } else if (user.isActive === false) {
    throw new HttpError(403, 'account_locked', 'Tài khoản đã bị khoá. Liên hệ quản trị để mở lại.');
  }
  await users.doc(user.id).update({ lastLogin: now.toISOString() });
  return user;
}

export function validateNewPassword(pw: string) {
  if (typeof pw !== 'string' || pw.length < 8) throw new HttpError(400, 'weak_password', 'Mật khẩu mới cần ít nhất 8 ký tự.');
  if (WEAK_DEFAULTS.has(pw)) throw new HttpError(400, 'weak_password', 'Không dùng lại mật khẩu mặc định.');
}

export async function changePassword(db: Firestore, uid: string, oldPw: string, newPw: string) {
  const ref = db.collection(COL.users).doc(uid);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, 'not_found');
  const u = snap.data() as OpsUser;
  if (!verifyPassword(oldPw, u.passwordHash)) throw new HttpError(400, 'bad_old_password', 'Mật khẩu hiện tại không đúng.');
  validateNewPassword(newPw);
  await ref.update({ passwordHash: hashPassword(newPw), mustChangePassword: false });
}

export async function listUsers(db: Firestore) {
  const [snap, legacySnap] = await Promise.all([db.collection(COL.users).get(), db.collection(COL.legacyUsers).get()]);
  const users: Record<string, unknown>[] = snap.docs.map(d => {
    const { passwordHash: _omit, ...rest } = d.data() as OpsUser;
    return { ...rest, id: d.id };
  });
  // Tài khoản cũ (system_users) chỉ được chuyển sang ops_users ở lần đăng nhập đầu tiên.
  // Vẫn liệt kê để quản trị thấy đủ, đánh dấu legacy và không trả về bất kỳ trường mật khẩu nào.
  const known = new Set(snap.docs.flatMap(d => [d.id, normUser((d.data() as OpsUser).username)]));
  for (const d of legacySnap.docs) {
    const L = d.data() as any;
    const username = normUser(L.username);
    if (!username || known.has(d.id) || known.has(username)) continue;
    users.push({
      id: d.id, username, displayName: L.displayName || username,
      role: L.role === 'super_admin' ? 'admin' : 'manager',
      isActive: L.isActive !== false, lastLogin: L.lastLogin, legacy: true,
    });
  }
  return users;
}

/** Ghi nhật ký thao tác tài khoản (KHÔNG bao giờ ghi mật khẩu). */
async function auditUser(db: Firestore, who: { uid: string; name: string; role: Role } | undefined, label: string, description: string, targetName: string, now: Date) {
  if (!who) return;
  const a = db.collection(COL.audit).doc();
  await a.set({ id: a.id, timestamp: now.toISOString(), username: who.uid, displayName: who.name, role: who.role, actionType: 'USER_UPDATE', actionLabel: label, description, targetName });
}

export async function upsertUser(db: Firestore, body: any, now = new Date(), who?: { uid: string; name: string; role: Role }) {
  const username = normUser(body?.username);
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new HttpError(400, 'bad_username', 'Tên đăng nhập 3–32 ký tự: chữ không dấu, số, . _ -');
  const role: Role = body?.role === 'admin' ? 'admin' : 'manager';
  const displayName = String(body?.displayName || username).slice(0, 60);
  const isActive = body?.isActive !== false;
  const users = db.collection(COL.users);
  const existing = await users.where('username', '==', username).limit(1).get();
  if (body?.id) {
    const id = String(body.id);
    // Quản trị không tự hạ quyền / tự khoá chính mình (tránh mất hết quyền quản trị)
    if (who && id === who.uid && (role !== 'admin' || !isActive)) throw new HttpError(400, 'self_lockout', 'Không tự hạ quyền hoặc tự khoá tài khoản đang đăng nhập.');
    const ref = users.doc(id);
    const snap = await ref.get();
    if (!existing.empty && existing.docs[0].id !== ref.id) throw new HttpError(409, 'username_taken', 'Tên đăng nhập đã có.');
    if (!snap.exists) {
      // Tài khoản web cũ (system_users) chưa từng đăng nhập web mới: Quản trị đặt mật khẩu mới thì chuyển luôn sang ops_users.
      const legacy = await db.collection(COL.legacyUsers).doc(id).get();
      if (!legacy.exists) throw new HttpError(404, 'not_found');
      if (!body.password) throw new HttpError(400, 'password_required', 'Tài khoản web cũ: nhập mật khẩu mới để chuyển sang web mới.');
      if ((legacy.data() as any)?.role === 'super_admin' || role !== 'manager') throw new HttpError(403, 'reset_managers_only', 'Chỉ đặt lại mật khẩu cho tài khoản Quản lý.');
      validateNewPassword(body.password);
      const user: OpsUser = { id, username, role, displayName, passwordHash: hashPassword(body.password), isActive, mustChangePassword: true, createdAt: now.toISOString() };
      await ref.set({ ...user, migratedFromLegacy: true, passwordResetAt: now.toISOString(), passwordResetBy: who?.name || '' });
      await auditUser(db, who, 'Đặt lại mật khẩu (chuyển tài khoản web cũ)', `${who?.name} đặt mật khẩu mới cho ${displayName} (${username}), quyền Quản lý. Người dùng phải đổi mật khẩu khi đăng nhập.`, displayName, now);
      return { id };
    }
    const cur = snap.data() as OpsUser;
    if (cur.role === 'admin' && who && id !== who.uid && (!isActive || role !== 'admin')) throw new HttpError(403, 'managers_only', 'Không khoá hoặc hạ quyền tài khoản Quản trị khác.');
    const patch: Record<string, unknown> = { username, role, displayName, isActive };
    if (body.password) {
      // Chỉ đặt lại mật khẩu cho tài khoản Quản lý; Quản trị tự đổi mật khẩu của mình ở mục "Đổi mật khẩu của tôi".
      if (cur.role !== 'manager' || role !== 'manager') throw new HttpError(403, 'reset_managers_only', 'Chỉ đặt lại mật khẩu cho tài khoản Quản lý. Quản trị tự đổi mật khẩu ở mục Đổi mật khẩu của tôi.');
      validateNewPassword(body.password);
      patch.passwordHash = hashPassword(body.password); patch.mustChangePassword = true;
      patch.passwordResetAt = now.toISOString(); patch.passwordResetBy = who?.name || '';
    }
    await ref.update(patch);
    const changes = [
      body.password ? 'đặt lại mật khẩu' : '',
      cur.role !== role ? `quyền ${cur.role === 'admin' ? 'Quản trị' : 'Quản lý'} → ${role === 'admin' ? 'Quản trị' : 'Quản lý'}` : '',
      cur.isActive !== isActive ? (isActive ? 'mở khoá đăng nhập' : 'khoá đăng nhập') : '',
      cur.username !== username ? `tên đăng nhập ${cur.username} → ${username}` : '',
      cur.displayName !== displayName ? `tên hiển thị → ${displayName}` : '',
    ].filter(Boolean);
    if (changes.length) await auditUser(db, who, 'Sửa tài khoản', `${who?.name} sửa tài khoản ${displayName}: ${changes.join(', ')}`, displayName, now);
    return { id: ref.id };
  }
  if (!existing.empty) throw new HttpError(409, 'username_taken', 'Tên đăng nhập đã có.');
  const legacyClash = await db.collection(COL.legacyUsers).where('username', '==', username).limit(1).get();
  if (!legacyClash.empty) throw new HttpError(409, 'username_taken', 'Tên đăng nhập đã có (tài khoản web cũ). Bấm vào tài khoản đó để đặt lại mật khẩu.');
  validateNewPassword(body?.password);
  const ref = users.doc();
  const user: OpsUser = {
    id: ref.id, username, role, displayName,
    passwordHash: hashPassword(body.password), isActive: true, mustChangePassword: true, createdAt: now.toISOString(),
  };
  await ref.set(user);
  await auditUser(db, who, 'Thêm tài khoản', `${who?.name} thêm tài khoản ${displayName} (${username}), quyền ${role === 'admin' ? 'Quản trị' : 'Quản lý'}`, displayName, now);
  return { id: ref.id };
}

type Who = { uid: string; name: string; role: Role };

/** Đọc tài khoản đích (ops_users, hoặc tài khoản web cũ chưa chuyển) và chỉ cho thao tác với tài khoản Quản lý, không phải chính mình. */
async function managerTarget(db: Firestore, who: Who, id: string) {
  if (!id) throw new HttpError(400, 'missing_id');
  if (id === who.uid) throw new HttpError(400, 'self_lockout', 'Không tự khoá hoặc tự xoá tài khoản đang đăng nhập.');
  const ref = db.collection(COL.users).doc(id);
  const snap = await ref.get();
  if (snap.exists) {
    const u = snap.data() as OpsUser;
    if (u.role !== 'manager') throw new HttpError(403, 'managers_only', 'Chỉ khoá hoặc xoá được tài khoản Quản lý.');
    return { ref, exists: true as const, username: normUser(u.username), displayName: u.displayName || u.username, isActive: u.isActive !== false };
  }
  const legacy = await db.collection(COL.legacyUsers).doc(id).get();
  if (!legacy.exists) throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản.');
  const L = legacy.data() as any;
  if (L.role === 'super_admin') throw new HttpError(403, 'managers_only', 'Chỉ khoá hoặc xoá được tài khoản Quản lý.');
  const username = normUser(L.username);
  return { ref, exists: false as const, username, displayName: L.displayName || username, isActive: L.isActive !== false };
}

/**
 * Khoá / mở khoá đăng nhập tài khoản Quản lý. Tài khoản web cũ chưa chuyển: tạo bản ghi ops_users đã khoá,
 * mật khẩu ngẫu nhiên không ai biết (đăng nhập luôn tìm ops_users trước nên mật khẩu web cũ hết dùng).
 * revoke: thu hồi phiên đăng nhập đang mở (Firebase), truyền từ ngoài để dễ kiểm thử.
 */
export async function setUserLocked(db: Firestore, who: Who, id: string, locked: boolean, revoke: (uid: string) => Promise<void>, now = new Date()) {
  const t = await managerTarget(db, who, id);
  const stamp = locked ? { lockedAt: now.toISOString(), lockedBy: who.name } : { unlockedAt: now.toISOString(), unlockedBy: who.name };
  if (t.exists) await t.ref.update({ isActive: !locked, ...stamp });
  else {
    if (!locked) throw new HttpError(400, 'legacy_unlock', 'Tài khoản web cũ chưa khoá. Muốn cấp quyền vào web mới thì bấm "Đặt lại mật khẩu".');
    const user: OpsUser = { id, username: t.username, displayName: t.displayName, role: 'manager', passwordHash: hashPassword(randomUUID() + randomUUID()), isActive: false, mustChangePassword: true, createdAt: now.toISOString() };
    await t.ref.set({ ...user, migratedFromLegacy: true, ...stamp });
  }
  if (locked) await revoke(id).catch(() => undefined);
  await auditUser(db, who, locked ? 'Khoá tài khoản' : 'Mở khoá tài khoản', `${who.name} ${locked ? 'khoá' : 'mở khoá'} đăng nhập tài khoản ${t.displayName} (${t.username})`, t.displayName, now);
  return { id, isActive: !locked };
}

/** Xoá hẳn tài khoản Quản lý: bản ghi ops_users + mọi bản ghi web cũ cùng tên đăng nhập (để không bị tạo lại khi đăng nhập), thu hồi phiên. */
export async function deleteManagerUser(db: Firestore, who: Who, id: string, confirmUsername: string, removeAuth: (uid: string) => Promise<void>, now = new Date()) {
  const t = await managerTarget(db, who, id);
  if (normUser(confirmUsername) !== t.username) throw new HttpError(400, 'confirm_mismatch', 'Gõ đúng tên đăng nhập để xác nhận xoá.');
  if (t.exists) await t.ref.delete();
  const legacyCol = db.collection(COL.legacyUsers);
  const sameName = await legacyCol.where('username', '==', t.username).get();
  const ids = new Set([...sameName.docs.map(d => d.id)]);
  if ((await legacyCol.doc(id).get()).exists) ids.add(id);
  for (const lid of ids) await legacyCol.doc(lid).delete();
  await removeAuth(id).catch(() => undefined);
  await auditUser(db, who, 'Xoá tài khoản', `${who.name} xoá tài khoản Quản lý ${t.displayName} (${t.username})`, t.displayName, now);
  return { id, deleted: true };
}

/** Kiểm tra tài khoản còn hoạt động và lấy quyền mới nhất (quyền / khoá đổi có hiệu lực ngay, không chờ đăng nhập lại). */
export async function currentUserState(db: Firestore, uid: string): Promise<{ role: Role; isActive: boolean } | null> {
  const snap = await db.collection(COL.users).doc(uid).get();
  if (!snap.exists) return null;
  const u = snap.data() as OpsUser;
  return { role: u.role === 'admin' ? 'admin' : 'manager', isActive: u.isActive !== false };
}
