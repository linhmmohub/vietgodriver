import { useEffect, useState, type FormEvent } from 'react';
import { LayoutDashboard, Users, CalendarCheck, Shirt, Wallet, Settings as Cog, LogOut, Bot, ClipboardCheck, Clock } from 'lucide-react';
import { SessionProvider, useSession } from './lib/session';
import { useBotStatus, useDrivers } from './lib/data';
import { Btn, Field, Input, Card, ErrorBox } from './components/ui';
import Dashboard from './pages/Dashboard';
import Drivers from './pages/Drivers';
import AttendancePage from './pages/Attendance';
import TimingPage from './pages/Timing';
import Uniform from './pages/Uniform';
import Expenses from './pages/Expenses';
import SettingsPage from './pages/Settings';
import Approvals, { usePendingCount } from './pages/Approvals';

const PAGES = [
  { id: 'tong-quan', label: 'Hôm nay', icon: LayoutDashboard, el: Dashboard },
  { id: 'diem-danh', label: 'Điểm danh', icon: CalendarCheck, el: AttendancePage },
  { id: 'gio-giac', label: 'Giờ giấc', icon: Clock, el: TimingPage },
  { id: 'tai-xe', label: 'Tài xế', icon: Users, el: Drivers },
  { id: 'cho-duyet', label: 'Chờ duyệt', icon: ClipboardCheck, el: Approvals },
  { id: 'dong-phuc', label: 'Đồng phục & cọc', icon: Shirt, el: Uniform },
  { id: 'thu-chi', label: 'Thu chi', icon: Wallet, el: Expenses },
  { id: 'cai-dat', label: 'Cài đặt', icon: Cog, el: SettingsPage },
] as const;

function useHash() {
  const [h, setH] = useState(() => location.hash.slice(1) || 'tong-quan');
  useEffect(() => { const f = () => setH(location.hash.slice(1) || 'tong-quan'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return h;
}

function BotBadge() {
  const s = useBotStatus();
  const ageMin = s?.lastSeenAt ? (Date.now() - Date.parse(s.lastSeenAt)) / 60000 : Infinity;
  const ok = ageMin < 8; // bot báo 3 phút/lần
  const dataErr = useDrivers().error;
  return (
    <>
      <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`} title={s?.lastError || ''}>
        <Bot size={14} />
        <span className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
        {ok ? 'Bot Zalo đang kết nối' : s?.lastSeenAt ? `Bot mất kết nối ${Math.round(ageMin)} phút` : 'Bot chưa kết nối'}
      </div>
      {dataErr && <div className="mt-2 rounded-lg bg-amber-50 text-amber-800 px-3 py-2 text-xs">{dataErr} <button className="underline ml-1" onClick={() => location.reload()}>Tải lại</button></div>}
    </>
  );
}

function Shell() {
  const { me, logout } = useSession();
  const hash = useHash();
  const page = PAGES.find(p => hash.startsWith(p.id)) || PAGES[0];
  const Page = page.el;
  const pendingCount = usePendingCount();
  const badge = (id: string, small = false) => id === 'cho-duyet' && pendingCount > 0
    ? <span className={`${small ? 'absolute -top-1 right-1/4 min-w-4 h-4 text-[10px]' : 'ml-auto min-w-5 h-5 text-xs'} px-1 rounded-full bg-rose-500 text-white grid place-items-center num`}>{pendingCount}</span>
    : null;
  return (
    <div className="min-h-full lg:flex">
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-5 py-5 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-amber-500 text-white grid place-items-center font-bold">V</div>
          <div><div className="font-semibold text-slate-900 leading-tight">VietGo Ops</div><div className="text-xs text-slate-500">Tĩnh Gia – Nghi Sơn</div></div>
        </div>
        <nav className="flex-1 px-3 space-y-0.5">
          {PAGES.map(p => (
            <a key={p.id} href={'#' + p.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${page.id === p.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              <p.icon size={18} />{p.label}{badge(p.id)}
            </a>
          ))}
        </nav>
        <div className="p-3 space-y-2 border-t border-slate-200">
          <BotBadge />
          <div className="flex items-center justify-between px-1">
            <div className="text-xs"><div className="font-medium text-slate-800">{me!.name}</div><div className="text-slate-500">{me!.role === 'admin' ? 'Quản trị' : 'Quản lý'}</div></div>
            <button onClick={logout} className="p-2 rounded hover:bg-slate-100 text-slate-500" title="Đăng xuất"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2"><div className="h-8 w-8 rounded-lg bg-amber-500 text-white grid place-items-center font-bold">V</div><span className="font-semibold">VietGo Ops</span></div>
        <button onClick={logout} className="p-2 text-slate-500"><LogOut size={18} /></button>
      </header>
      <main className="lg:pl-60 flex-1 min-w-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-8">
          <div className="lg:hidden mb-4"><BotBadge /></div>
          <Page />
        </div>
      </main>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-8">
        {PAGES.map(p => (
          <a key={p.id} href={'#' + p.id} className={`relative flex flex-col items-center gap-0.5 py-2 text-[10px] ${page.id === p.id ? 'text-amber-600' : 'text-slate-500'}`}>
            <p.icon size={20} />{p.label.split(' ')[0]}{badge(p.id, true)}
          </a>
        ))}
      </nav>
    </div>
  );
}

function Login() {
  const { login } = useSession();
  const [u, setU] = useState(''); const [p, setP] = useState('');
  const [err, setErr] = useState<string | null>(() => { const k = sessionStorage.getItem('kicked'); sessionStorage.removeItem('kicked'); return k; }); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await login(u, p); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <div className="min-h-full grid place-items-center p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="h-10 w-10 rounded-lg bg-amber-500 text-white grid place-items-center font-bold text-lg">V</div>
          <div><div className="font-semibold text-slate-900">VietGo Ops</div><div className="text-xs text-slate-500">Quản lý tài xế & điểm danh Zalo</div></div>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <ErrorBox error={err} />
          <Field label="Tên đăng nhập"><Input value={u} onChange={e => setU(e.target.value)} autoComplete="username" autoFocus /></Field>
          <Field label="Mật khẩu"><Input type="password" value={p} onChange={e => setP(e.target.value)} autoComplete="current-password" /></Field>
          <Btn className="w-full justify-center" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</Btn>
        </form>
      </Card>
    </div>
  );
}

function ForceChangePassword() {
  const { api, clearMustChange, logout } = useSession();
  const [oldPw, setOld] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (pw !== pw2) return setErr('Hai mật khẩu mới không khớp.');
    try { await api('/api/v2/auth/password', { oldPassword: oldPw, newPassword: pw }); clearMustChange(); } catch (x: any) { setErr(x.message); }
  }
  return (
    <div className="min-h-full grid place-items-center p-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="font-semibold text-slate-900 mb-1">Đổi mật khẩu trước khi dùng</h1>
        <p className="text-sm text-slate-500 mb-4">Mật khẩu hiện tại là mật khẩu mặc định hoặc do admin đặt. Hãy đặt mật khẩu riêng, ít nhất 8 ký tự.</p>
        <form onSubmit={submit} className="space-y-3">
          <ErrorBox error={err} />
          <Field label="Mật khẩu hiện tại"><Input type="password" value={oldPw} onChange={e => setOld(e.target.value)} /></Field>
          <Field label="Mật khẩu mới"><Input type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Nhập lại mật khẩu mới"><Input type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" /></Field>
          <div className="flex gap-2"><Btn className="flex-1 justify-center">Lưu mật khẩu</Btn><Btn type="button" variant="ghost" onClick={logout}>Thoát</Btn></div>
        </form>
      </Card>
    </div>
  );
}

function Gate() {
  const { me, loading } = useSession();
  if (loading) return <div className="min-h-full grid place-items-center text-slate-400 text-sm">Đang tải…</div>;
  if (!me) return <Login />;
  if (me.mustChangePassword) return <ForceChangePassword />;
  return <Shell />;
}

export default function App() {
  return <SessionProvider><Gate /></SessionProvider>;
}
