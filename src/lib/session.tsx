import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithCustomToken, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';
import { friendlyError } from './errors';
import type { Role } from '../../shared/model';

export interface Me { uid: string; name: string; role: Role; mustChangePassword: boolean }

interface Ctx {
  me: Me | null;
  loading: boolean;
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
  api<T = any>(path: string, body?: unknown, method?: string): Promise<T>;
  clearMustChange(): void;
}

const SessionCtx = createContext<Ctx>(null as any);
export const useSession = () => useContext(SessionCtx);

async function toMe(u: User): Promise<Me | null> {
  const t = await u.getIdTokenResult();
  const role = t.claims.role as Role | undefined;
  if (role !== 'admin' && role !== 'manager') return null;
  return {
    uid: u.uid, role, name: (t.claims.displayName as string) || u.uid,
    mustChangePassword: sessionStorage.getItem('mustChange:' + u.uid) === '1',
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => onAuthStateChanged(auth, async u => {
    setMe(u ? await toMe(u) : null);
    setLoading(false);
  }), []);

  async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
    const token = await auth.currentUser?.getIdToken();
    let res: Response;
    try {
      res = await fetch(path, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) { throw new Error(friendlyError(e)); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendlyError(data.message || data.error || 'Lỗi ' + res.status));
    return data as T;
  }

  // Tài khoản bị Quản trị khoá / xoá: hỏi máy chủ mỗi phút và khi quay lại tab; bị từ chối (401) thì đăng xuất ngay.
  useEffect(() => {
    if (!me) return;
    let stop = false;
    const check = async () => {
      const token = await auth.currentUser?.getIdToken().catch(() => null);
      if (!token) { if (!stop) { sessionStorage.setItem('kicked', 'Phiên đăng nhập đã hết. Đăng nhập lại.'); await signOut(auth); } return; }
      const res = await fetch('/api/v2/auth/password', { headers: { Authorization: 'Bearer ' + token } }).catch(() => null);
      if (!stop && res && res.status === 401) {
        sessionStorage.setItem('kicked', 'Tài khoản đã bị khoá hoặc bị xoá. Liên hệ quản trị.');
        await signOut(auth);
      }
    };
    check();
    const t = setInterval(check, 5 * 60_000); // 5 phút/lần (tiết kiệm hạn mức Firebase)
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [me?.uid]);

  async function login(username: string, password: string) {
    const out = await api<{ token: string; user: { id: string; mustChangePassword: boolean } }>('/api/v2/auth/login', { username, password });
    if (out.user.mustChangePassword) sessionStorage.setItem('mustChange:' + out.user.id, '1');
    const cred = await signInWithCustomToken(auth, out.token).catch(e => { throw new Error(friendlyError(e)); });
    setMe(await toMe(cred.user));
  }

  return (
    <SessionCtx.Provider value={{
      me, loading, login, api,
      logout: () => signOut(auth),
      clearMustChange: () => { if (me) { sessionStorage.removeItem('mustChange:' + me.uid); setMe({ ...me, mustChangePassword: false }); } },
    }}>
      {children}
    </SessionCtx.Provider>
  );
}
