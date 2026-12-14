// Đường dẫn cũ bot đang gọi: GET /api/drivers (giữ nguyên hợp đồng {data, count}).
import { adminDb } from './_lib/admin.js';
import { activeDriversForBot, inactiveDriversForBot } from './_lib/core.js';
import { handler, requireBotKey } from './_lib/http.js';

export default handler(['GET'], async req => {
  requireBotKey(req, 'BOT_API_KEY', 'DRIVER_API_KEY');
  const [data, inactive] = await Promise.all([activeDriversForBot(adminDb()), inactiveDriversForBot(adminDb())]);
  return { data, count: data.length, inactive };
});
