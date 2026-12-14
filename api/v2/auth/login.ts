import { adminAuth, adminDb } from '../../_lib/admin.js';
import { login } from '../../_lib/core.js';
import { handler } from '../../_lib/http.js';

export default handler(['POST'], async req => {
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const user = await login(adminDb(), body.username, body.password);
  const token = await adminAuth().createCustomToken(user.id, { role: user.role, displayName: user.displayName });
  return { token, user: { id: user.id, username: user.username, displayName: user.displayName, role: user.role, mustChangePassword: !!user.mustChangePassword } };
});
