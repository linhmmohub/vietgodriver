import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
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

function UsersCard() {
  const { api } = useSession();
  const [users, setUsers] = useState<U[]>([]);
  const [edit, setEdit] = useState<Partial<U> & { password?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<{ users: U[] }>('/api/v2/users').then(r => setUsers(r.users)).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  async function save() {
    setErr(null);
    try { await api('/api/v2/users', edit); setEdit(null); load(); } catch (x: any) { setErr(x.message); }
  }
  return (
    <Card>
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <h2 className="font-medium">Tài khoản quản lý</h2>
        <Btn variant="outline" onClick={() => setEdit({ role: 'manager', isActive: true })}><Plus size={14} />Thêm tài khoản</Btn>
      </div>
      {!edit && <div className="px-4 pt-3"><ErrorBox error={err} /></div>}
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">{users.map(u => (
          <tr key={u.id} className={u.legacy ? '' : 'hover:bg-slate-50 cursor-pointer'} onClick={() => { if (!u.legacy) setEdit(u); }}
            title={u.legacy ? 'Tài khoản từ web cũ. Người này đăng nhập web mới bằng mật khẩu cũ một lần là tài khoản được chuyển sang và sửa được.' : undefined}>
            <td className="px-4 py-2.5 font-medium">{u.displayName}<div className="text-xs text-slate-500">{u.username}</div></td>
            <td className="px-3">{u.role === 'admin' ? <Tag tone="amber">Quản trị</Tag> : <Tag>Quản lý</Tag>}</td>
            <td className="px-3">{u.legacy ? <Tag tone="amber">Chưa đăng nhập web mới</Tag> : u.isActive ? <Tag tone="emerald">Hoạt động</Tag> : <Tag tone="rose">Đã khoá</Tag>}</td>
            <td className="px-3 text-xs text-slate-500 hidden sm:table-cell">{u.legacy ? 'Tài khoản web cũ' : u.lastLogin ? 'Đăng nhập ' + dateVN(u.lastLogin.slice(0, 10)) : 'Chưa đăng nhập'}</td>
          </tr>
        ))}</tbody>
      </table>
      <p className="px-4 py-3 text-xs text-slate-500">Quản trị: toàn quyền, xoá được hồ sơ và khoản chi. Quản lý: thêm/sửa tài xế, điểm danh, thu chi, không xoá được.</p>
      {edit && (
        <Modal title={edit.id ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={() => setEdit(null)} footer={<><Btn variant="ghost" onClick={() => setEdit(null)}>Huỷ</Btn><Btn onClick={save}>Lưu</Btn></>}>
          <ErrorBox error={err} />
          <div className="space-y-3">
            <Field label="Tên hiển thị"><Input value={edit.displayName || ''} onChange={e => setEdit({ ...edit, displayName: e.target.value })} /></Field>
            <Field label="Tên đăng nhập"><Input value={edit.username || ''} onChange={e => setEdit({ ...edit, username: e.target.value.toLowerCase() })} /></Field>
            <Field label="Quyền"><Select value={edit.role} onChange={e => setEdit({ ...edit, role: e.target.value as U['role'] })}><option value="manager">Quản lý</option><option value="admin">Quản trị</option></Select></Field>
            <Field label={edit.id ? 'Đặt lại mật khẩu (để trống nếu giữ nguyên)' : 'Mật khẩu ban đầu'} hint="Người dùng sẽ phải đổi mật khẩu ở lần đăng nhập tiếp theo."><Input type="password" value={edit.password || ''} onChange={e => setEdit({ ...edit, password: e.target.value })} autoComplete="new-password" /></Field>
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isActive !== false} onChange={e => setEdit({ ...edit, isActive: e.target.checked })} />Cho phép đăng nhập</label>}
          </div>
        </Modal>
      )}
    </Card>
  );
}
