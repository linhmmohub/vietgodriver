import { adminDb } from '../../_lib/admin.js';
import { changePassword } from '../../_lib/core.js';
import { handler, requireUser } from '../../_lib/http.js';

export default handler(['POST'], async req => {
  const me = await requireUser(req);
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  await changePassword(adminDb(), me.uid, body.oldPassword, body.newPassword);
  return { ok: true };
});
