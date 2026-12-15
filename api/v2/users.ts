import { adminDb } from '../_lib/admin.js';
import { listUsers, upsertUser } from '../_lib/core.js';
import { handler, requireUser } from '../_lib/http.js';

export default handler(['GET', 'POST'], async req => {
  const who = await requireUser(req, ['admin']);
  if (req.method === 'GET') return { users: await listUsers(adminDb()) };
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  return upsertUser(adminDb(), body, new Date(), who);
});
