// Bot gửi bản ghi điểm danh (attendance_records.json) lên; trả về thay đổi quản lý làm trên web.
import { adminDb } from '../../_lib/admin.js';
import { applyZaloEvents, recordHeartbeat, syncBotRecords, webChangesSince } from '../../_lib/core.js';
import { handler, requireBotKey } from '../../_lib/http.js';

export default handler(['POST'], async req => {
  requireBotKey(req, 'BOT_API_KEY');
  const db = adminDb();
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  // Lấy thay đổi của web TRƯỚC khi ghi bản của bot, để bot luôn nhận được sửa đổi của quản lý.
  const webChanges = await webChangesSince(db, String(body.webChangesSince || ''));
  const results = await syncBotRecords(db, body.records || []);
  // Gắn Zalo lần đầu / lần điểm danh bị chặn vì dùng mã của người khác.
  const zaloResults = Array.isArray(body.zaloEvents) && body.zaloEvents.length ? await applyZaloEvents(db, body.zaloEvents) : [];
  if (body.heartbeat) await recordHeartbeat(db, body.heartbeat);
  return { results, webChanges, zaloResults, serverTime: new Date().toISOString() };
});
