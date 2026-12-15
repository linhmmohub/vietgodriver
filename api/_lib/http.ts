import { timingSafeEqual, scryptSync, randomBytes } from 'node:crypto';
import { adminAuth, adminDb } from './admin.js';
import type { Role } from '../../shared/model.js';

export type Req = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: any;
};
export type Res = {
  status(code: number): Res;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
  end(): void;
};

export const QUOTA_MSG = 'Hệ thống dữ liệu đã dùng hết hạn mức miễn phí trong ngày. Web sẽ dùng lại được sau 15:00 (giờ VN). Bot Zalo vẫn điểm danh bình thường và sẽ tự gửi bù.';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message || code); }
}

const header = (req: Req, name: string) => {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v || '';
};

export const q = (req: Req, name: string) => {
  const v = req.query?.[name];
  return (Array.isArray(v) ? v[0] : v) || '';
};

function safeEqual(a: string, b: string) {
  const A = Buffer.from(a); const B = Buffer.from(b);
  return A.length === B.length && timingSafeEqual(A, B);
}

/** Khoá dành cho bot Zalo (Authorization: Bearer ... hoặc X-API-Key). */
export function requireBotKey(req: Req, ...envNames: string[]) {
  const token = (header(req, 'authorization') || header(req, 'x-api-key')).replace(/^Bearer\s+/i, '').trim();
  const keys = envNames.map(n => process.env[n]?.trim()).filter((k): k is string => !!k && k.length >= 24);
  if (!keys.length) throw new HttpError(503, 'api_key_not_configured', `Chưa đặt ${envNames.join(' / ')} trên máy chủ.`);
  if (!token || !keys.some(k => safeEqual(token, k))) throw new HttpError(401, 'unauthorized');
}

/** Người dùng web: kiểm tra phiên đăng nhập Firebase và quyền. */
export async function requireUser(req: Req, roles: Role[] = ['admin', 'manager']) {
  const token = header(req, 'authorization').replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new HttpError(401, 'unauthorized');
  let decoded;
  try { decoded = await adminAuth().verifyIdToken(token); } catch { throw new HttpError(401, 'unauthorized'); }
  // Quyền và trạng thái lấy từ hồ sơ tài khoản (ops_users), không tin quyền cũ trong phiên đăng nhập:
  // Quản trị đổi quyền / khoá tài khoản là có hiệu lực ngay với các thao tác qua máy chủ.
  const snap = await adminDb().collection('ops_users').doc(decoded.uid).get();
  const u = snap.exists ? (snap.data() as { role?: string; isActive?: boolean; displayName?: string }) : null;
  if (!u || u.isActive === false) throw new HttpError(401, 'unauthorized', 'Tài khoản đã bị khoá hoặc không còn tồn tại.');
  const role: Role = u.role === 'admin' ? 'admin' : 'manager';
  if (!roles.includes(role)) throw new HttpError(403, 'forbidden');
  return { uid: decoded.uid, role, name: u.displayName || (decoded.displayName as string) || decoded.uid };
}

export function hashPassword(pw: string) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString('hex')}`;
}
export function verifyPassword(pw: string, stored: string) {
  const [kind, salt, hash] = (stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  return safeEqual(scryptSync(pw, salt, 64).toString('hex'), hash);
}

/** Bọc handler: CORS chặt, JSON, lỗi gọn. */
export function handler(methods: string[], fn: (req: Req, res: Res) => Promise<unknown>) {
  return async (req: Req, res: Res) => {
    const origin = process.env.WEB_ORIGIN || '';
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, X-API-Key, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', [...methods, 'OPTIONS'].join(', '));
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    if (!methods.includes(req.method || 'GET')) { res.status(405).json({ error: 'method_not_allowed' }); return; }
    try {
      const out = await fn(req, res);
      if (out !== undefined) res.status(200).json(out);
    } catch (e: any) {
      if (e instanceof HttpError) { res.status(e.status).json({ error: e.code, message: e.message }); return; }
      const msg = String(e?.message || '');
      if (/RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg) || e?.code === 8) {
        res.status(503).json({ error: 'quota_exceeded', message: QUOTA_MSG }); return;
      }
      if (/DEADLINE_EXCEEDED|UNAVAILABLE|ECONNRESET|ETIMEDOUT/i.test(msg)) {
        res.status(503).json({ error: 'unavailable', message: 'Hệ thống dữ liệu đang chậm hoặc mất kết nối. Thử lại sau ít phút.' }); return;
      }
      console.error('[api]', e);
      res.status(500).json({ error: 'server_error', message: 'Lỗi máy chủ, thử lại sau. (' + msg.slice(0, 120) + ')' });
    }
  };
}
