import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithCustomToken, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';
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
    const res = await fetch(path, {
      method: method || (body === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || 'Lỗi ' + res.status);
    return data as T;
  }

  async function login(username: string, password: string) {
    const out = await api<{ token: string; user: { id: string; mustChangePassword: boolean } }>('/api/v2/auth/login', { username, password });
    if (out.user.mustChangePassword) sessionStorage.setItem('mustChange:' + out.user.id, '1');
    const cred = await signInWithCustomToken(auth, out.token);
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
