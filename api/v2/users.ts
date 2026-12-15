import { adminAuth, adminDb } from '../_lib/admin.js';
import { listUsers, upsertUser, setUserLocked, deleteManagerUser } from '../_lib/core.js';
import { handler, requireUser } from '../_lib/http.js';

/** Thu hồi phiên đăng nhập đang mở của tài khoản (bỏ qua nếu tài khoản chưa từng đăng nhập web mới). */
const revoke = async (uid: string) => { await adminAuth().revokeRefreshTokens(uid); };
const removeAuth = async (uid: string) => {
  await adminAuth().revokeRefreshTokens(uid).catch(() => undefined);
  await adminAuth().deleteUser(uid);
};

export default handler(['GET', 'POST'], async req => {
  const who = await requireUser(req, ['admin']);
  if (req.method === 'GET') return { users: await listUsers(adminDb()) };
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  if (body.action === 'lock' || body.action === 'unlock') return setUserLocked(adminDb(), who, String(body.id || ''), body.action === 'lock', revoke);
  if (body.action === 'delete') return deleteManagerUser(adminDb(), who, String(body.id || ''), String(body.confirmUsername || ''), removeAuth);
  return upsertUser(adminDb(), body, new Date(), who);
});