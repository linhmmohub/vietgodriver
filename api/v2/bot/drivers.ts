import { adminDb } from '../../_lib/admin.js';
import { driversForBot, driversVersion, opsSettingsForBot } from '../../_lib/core.js';
import { handler, requireBotKey } from '../../_lib/http.js';

// Bot hỏi định kỳ. Có ?since=<mốc lần trước>: nếu danh sách không đổi thì chỉ tốn 1 lượt đọc Firestore.
export default handler(['GET'], async req => {
  requireBotKey(req, 'BOT_API_KEY');
  const db = adminDb();
  const since = String((req.query?.since as string) || '');
  // Giờ hoạt động VietGo (Cài đặt) gửi kèm mỗi lần, kể cả khi danh sách không đổi
  const settings = await opsSettingsForBot(db).catch(() => undefined);
  if (since) {
    const v = await driversVersion(db);
    if (v && v <= since) return { unchanged: true, version: v, settings };
  }
  return { ...(await driversForBot(db)), settings };
});