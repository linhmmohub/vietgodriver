import { useEffect, useState } from 'react';
import { Plus, KeyRound, Pencil } from 'lucide-react';
import { useSession } from '../lib/session';
import { useBotStatus } from '../lib/data';
import { Card, PageHeader, Btn, Field, Input, Select, Modal, Tag, ErrorBox, timeVN, dateVN } from '../components/ui';

export default function SettingsPage() {
  const { me } = useSession();
  return (
    <>
      <PageHeader title="Cài đặt" />
      <div className="grid lg:grid-cols-2 gap-4">
        <BotCard />
        <PasswordCard />
        {me!.role === 'admin' && <div className="lg:col-span-2"><UsersCard /></div>}
      </div>
    </>
  );
}

function BotCard() {
  const s = useBotStatus();
  const ok = s?.lastSeenAt && Date.now() - Date.parse(s.lastSeenAt) < 3 * 60_000;
  return (
    <Card className="p-4">
      <h2 className="font-medium mb-3">Kết nối bot Zalo</h2>
      {!s ? <p className="text-sm text-slate-500">Bot chưa gửi tín hiệu lần nào. Kiểm tra VIETGO_API_BASE và BOT_API_KEY trong file .env của bot.</p> : (
        <dl className="grid grid-cols-2 gap-y-2 text-sm">
          <dt className="text-slate-500">Trạng thái</dt><dd>{ok ? <Tag tone="emerald">Đang kết nối</Tag> : <Tag tone="rose">Mất kết nối</Tag>}</dd>
          <dt className="text-slate-500">Tín hiệu gần nhất</dt><dd className="num">{timeVN(s.lastSeenAt)} {dateVN(s.lastSeenAt?.slice(0, 10))}</dd>
          <dt className="text-slate-500">Tài xế bot đang nắm</dt><dd className="num">{s.driversLoaded}</dd>
          <dt className="text-slate-500">Chờ gửi lên web</dt><dd className="num">{s.pendingQueue}</dd>
          <dt className="text-slate-500">Phiên bản</dt><dd>{s.version || '–'}</dd>
          {s.lastError && <><dt className="text-slate-500">Lỗi gần nhất</dt><dd className="text-rose-600 text-xs">{s.lastError}</dd></>}
        </dl>
      )}
    </Card>
  );
}

function PasswordCard() {
  const { api } = useSession();
  const [o, setO] = useState(''); const [n, setN] = useState('');
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  async function save() {
    setErr(null); setMsg(null);
    try { await api('/api/v2/auth/password', { oldPassword: o, newPassword: n }); setMsg('Đã đổi mật khẩu.'); setO(''); setN(''); } catch (x: any) { setErr(x.message); }
  }
  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-medium">Đổi mật khẩu của tôi</h2>
      <ErrorBox error={err} />{msg && <div className="text-sm text-emerald-700">{msg}</div>}
      <Field label="Mật khẩu hiện tại"><Input type="password" value={o} onChange={e => setO(e.target.value)} /></Field>
      <Field label="Mật khẩu mới (ít nhất 8 ký tự)"><Input type="password" value={n} onChange={e => setN(e.target.value)} /></Field>
      <Btn onClick={save} disabled={!o || !n}>Đổi mật khẩu</Btn>
    </Card>
  );
}

type U = { id: string; username: string; displayName: string; role: 'admin' | 'manager'; isActive: boolean; lastLogin?: string; legacy?: boolean };

/** Mật khẩu tạm dễ đọc qua điện thoại (không có ký tự dễ nhầm 0/O, 1/l). */
function tempPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyz', d = '23456789';
  const r = (s: string) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  return 'Vg' + Array.from({ length: 4 }, () => r(a)).join('') + Array.from({ length: 4 }, () => r(d)).join('');
}

function UsersCard() {
  const { api, me } = useSession();
  const [users, setUsers] = useState<U[]>([]);
  const [edit, setEdit] = useState<Partial<U> & { password?: string } | null>(null);
  const [reset, setReset] = useState<U | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<{ users: U[] }>('/api/v2/users').then(r => setUsers(r.users)).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  async function save() {
    setErr(null);
    try { await api('/api/v2/users', edit); setEdit(null); load(); } catch (x: any) { setErr(x.message); }
  }
  return (
    <Card>
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Tài khoản quản lý</h2>
        <Btn variant="outline" onClick={() => { setErr(null); setEdit({ role: 'manager', isActive: true }); }}><Plus size={14} />Thêm tài khoản</Btn>
      </div>
      {!edit && !reset && <div className="px-4 pt-3"><ErrorBox error={err} /></div>}
      <ul className="divide-y divide-slate-100">{users.map(u => (
        <li key={u.id} className="px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-40">
            <div className="font-medium">{u.displayName}{u.id === me?.uid && <span className="ml-1 text-xs text-slate-400">(bạn)</span>}</div>
            <div className="text-xs text-slate-500">{u.username} · {u.legacy ? 'tài khoản web cũ' : u.lastLogin ? 'đăng nhập ' + dateVN(u.lastLogin.slice(0, 10)) : 'chưa đăng nhập'}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {u.role === 'admin' ? <Tag tone="amber">Quản trị</Tag> : <Tag>Quản lý</Tag>}
              {u.legacy ? <Tag tone="amber">Chưa đăng nhập web mới</Tag> : u.isActive ? <Tag tone="emerald">Hoạt động</Tag> : <Tag tone="rose">Đã khoá</Tag>}
            </div>
          </div>
          <div className="flex gap-2">
            <Btn variant="outline" onClick={() => { setErr(null); setReset(u); }}><KeyRound size={14} />Đặt lại mật khẩu</Btn>
            {!u.legacy && <Btn variant="ghost" onClick={() => { setErr(null); setEdit(u); }}><Pencil size={14} />Sửa</Btn>}
          </div>
        </li>
      ))}</ul>
      <p className="px-4 py-3 text-xs text-slate-500">Quản trị: toàn quyền, quản lý tài khoản, xoá được hồ sơ và khoản chi, đánh dấu "không làm thường xuyên". Quản lý: xem Tổng quan và Điểm danh hằng ngày, thêm/sửa tài xế, sửa điểm danh, thu chi; không xoá được, không quản lý tài khoản. Tài khoản web cũ: bấm "Đặt lại mật khẩu" là chuyển sang web mới ngay.</p>
      {reset && <ResetPasswordModal user={reset} onClose={() => setReset(null)} onDone={load} />}
      {edit && (
        <Modal title={edit.id ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={() => setEdit(null)} footer={<><Btn variant="ghost" onClick={() => setEdit(null)}>Huỷ</Btn><Btn onClick={save}>Lưu</Btn></>}>
          <ErrorBox error={err} />
          <div className="space-y-3">
            <Field label="Tên hiển thị"><Input value={edit.displayName || ''} onChange={e => setEdit({ ...edit, displayName: e.target.value })} /></Field>
            <Field label="Tên đăng nhập"><Input value={edit.username || ''} onChange={e => setEdit({ ...edit, username: e.target.value.toLowerCase() })} /></Field>
            <Field label="Quyền"><Select value={edit.role} disabled={edit.id === me?.uid} onChange={e => setEdit({ ...edit, role: e.target.value as U['role'] })}><option value="manager">Quản lý</option><option value="admin">Quản trị</option></Select></Field>
            {!edit.id && <Field label="Mật khẩu ban đầu (ít nhất 8 ký tự)" hint="Người dùng sẽ phải đổi mật khẩu ở lần đăng nhập đầu."><Input type="text" value={edit.password || ''} onChange={e => setEdit({ ...edit, password: e.target.value })} autoComplete="new-password" /></Field>}
            {edit.id && edit.id !== me?.uid && <label className="flex items-center gap-2 text-sm min-h-10"><input type="checkbox" className="size-5" checked={edit.isActive !== false} onChange={e => setEdit({ ...edit, isActive: e.target.checked })} />Cho phép đăng nhập</label>}
            {edit.id && <p className="text-xs text-slate-500">Đổi mật khẩu: dùng nút "Đặt lại mật khẩu" ở danh sách.</p>}
          </div>
        </Modal>
      )}
    </Card>
  );
}

function ResetPasswordModal({ user, onClose, onDone }: { user: U; onClose: () => void; onDone: () => void }) {
  const { api } = useSession();
  const [pw, setPw] = useState(tempPassword);
  const [role, setRole] = useState<U['role']>(user.role);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function save() {
    setErr(null); setBusy(true);
    try {
      await api('/api/v2/users', { id: user.id, username: user.username, displayName: user.displayName, role, isActive: user.legacy ? true : user.isActive, password: pw });
      setDone(true); onDone();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Đặt lại mật khẩu · ${user.displayName}`} onClose={onClose}
      footer={done ? <Btn onClick={onClose}>Xong</Btn> : <><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save} disabled={busy || pw.length < 8}>{busy ? 'Đang lưu…' : 'Đặt mật khẩu mới'}</Btn></>}>
      <ErrorBox error={err} />
      {done ? (
        <div className="space-y-2 text-sm">
          <p className="text-emerald-700 font-medium">Đã đặt mật khẩu mới cho {user.displayName}.</p>
          <p>Gửi riêng cho người này (không gửi vào nhóm):</p>
          <div className="rounded-lg bg-slate-100 px-3 py-2"><div>Tên đăng nhập: <b>{user.username}</b></div><div>Mật khẩu tạm: <b className="num select-all">{pw}</b></div></div>
          <p className="text-xs text-slate-500">Lần đăng nhập đầu, web sẽ bắt họ đổi sang mật khẩu riêng. Mật khẩu tạm không được lưu ở đâu để xem lại.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {user.legacy && <p className="text-sm rounded-lg bg-amber-50 text-amber-800 px-3 py-2">Tài khoản từ web cũ, chưa đăng nhập web mới. Đặt mật khẩu ở đây là chuyển sang web mới luôn; mật khẩu cũ không dùng được nữa.</p>}
          <Field label="Mật khẩu mới (ít nhất 8 ký tự)" hint="Đã tạo sẵn mật khẩu tạm, có thể sửa. Người dùng phải đổi ở lần đăng nhập tiếp theo.">
            <div className="flex gap-2"><Input type="text" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" className="num" /><Btn variant="outline" onClick={() => setPw(tempPassword())}>Tạo khác</Btn></div>
          </Field>
          <Field label="Quyền"><Select value={role} onChange={e => setRole(e.target.value as U['role'])}><option value="manager">Quản lý</option><option value="admin">Quản trị</option></Select></Field>
        </div>
      )}
    </Modal>
  );
}