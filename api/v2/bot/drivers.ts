import { adminDb } from '../../_lib/admin.js';
import { driversForBot, driversVersion } from '../../_lib/core.js';
import { handler, requireBotKey } from '../../_lib/http.js';

// Bot hỏi định kỳ. Có ?since=<mốc lần trước>: nếu danh sách không đổi thì chỉ tốn 1 lượt đọc Firestore.
export default handler(['GET'], async req => {
  requireBotKey(req, 'BOT_API_KEY');
  const db = adminDb();
  const since = String((req.query?.since as string) || '');
  if (since) {
    const v = await driversVersion(db);
    if (v && v <= since) return { unchanged: true, version: v };
  }
  return driversForBot(db);
});