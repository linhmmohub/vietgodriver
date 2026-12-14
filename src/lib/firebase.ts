import { initializeApp } from 'firebase/app';
import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
// Cấu hình web Firebase công khai (giống web cũ). Biến VITE_* nếu có sẽ được ưu tiên.
import applet from '../../firebase-applet-config.json';

const env = import.meta.env;
const a = applet as Record<string, string>;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || a.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || a.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || a.projectId,
  appId: env.VITE_FIREBASE_APP_ID || a.appId,
};
const databaseId = env.VITE_FIREBASE_DATABASE_ID || a.firestoreDatabaseId || '(default)';

export const app = initializeApp(config);
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true }, databaseId);
export const auth = getAuth(app);

if (env.VITE_USE_EMULATOR === 'true') {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
