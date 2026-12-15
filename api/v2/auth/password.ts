import { adminDb } from '../../_lib/admin.js';
import { changePassword } from '../../_lib/core.js';
import { handler, requireUser } from '../../_lib/http.js';

export default handler(['GET', 'POST'], async req => {
  const me = await requireUser(req);
  // GET: web hỏi định kỳ "tài khoản tôi còn hoạt động không"; bị khoá / xoá thì requireUser trả 401 và web tự đăng xuất.
  if (req.method === 'GET') return { ok: true, role: me.role };
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  await changePassword(adminDb(), me.uid, body.oldPassword, body.newPassword);
  return { ok: true };
});