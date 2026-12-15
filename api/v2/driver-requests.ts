// Duyệt hồ sơ tài xế.
// GET: danh sách yêu cầu (quản trị: tất cả; quản lý: của mình).
// POST {action:'submit', isNew, driver}: quản lý gửi yêu cầu thêm / sửa.
// POST {action:'review', id, decision, note}: quản trị duyệt / từ chối yêu cầu.
// POST {action:'reviewDriver', driverId, decision, note}: quản trị duyệt / từ chối hồ sơ đang "Chờ duyệt".
// POST {action:'unbindZalo', driverId}: quản trị gỡ gắn Zalo của tài xế.
// POST {action:'setExempt', driverId, exempt, reason}: quản trị thêm / bỏ tài xế khỏi DS không làm thường xuyên.
import { adminDb } from '../_lib/admin.js';
import { listDriverRequests, reviewDriverRequest, reviewPendingDriver, submitDriverRequest } from '../_lib/approvals.js';
import { setAttendanceExempt, unbindZalo } from '../_lib/core.js';
import { HttpError, handler, requireUser } from '../_lib/http.js';

export default handler(['GET', 'POST'], async req => {
  const who = await requireUser(req, ['admin', 'manager']);
  const db = adminDb();
  if (req.method === 'GET') return listDriverRequests(db, who);
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  if (body.action === 'submit') return submitDriverRequest(db, who, body);
  if (who.role !== 'admin') throw new HttpError(403, 'forbidden', 'Chỉ Quản trị được duyệt.');
  if (body.action === 'review') return reviewDriverRequest(db, who, body);
  if (body.action === 'reviewDriver') return reviewPendingDriver(db, who, body);
  if (body.action === 'unbindZalo') return unbindZalo(db, who, String(body.driverId || ''));
  if (body.action === 'setExempt') return setAttendanceExempt(db, who, String(body.driverId || ''), !!body.exempt, String(body.reason || ''));
  throw new HttpError(400, 'bad_action');
});
