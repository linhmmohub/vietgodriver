import { adminDb } from '../_lib/admin.js';
import { handler } from '../_lib/http.js';

export default handler(['GET'], async () => {
  let firestore = 'ok';
  try { await adminDb().collection('bot_status').doc('main').get(); } catch (e: any) { firestore = 'error: ' + (e?.message || e); }
  return { ok: firestore === 'ok', firestore, time: new Date().toISOString(), version: '2.0.0' };
});
