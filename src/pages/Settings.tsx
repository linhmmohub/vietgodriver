import { useEffect, useState } from 'react';
import { Plus, KeyRound, Pencil, Lock, LockOpen, Trash2 } from 'lucide-react';
import { useSession } from '../lib/session';
import { useBotStatus, useOpsSettings, saveWorkHours, setRainOn, saveSurgeSettings } from '../lib/data';
import { Card, PageHeader, Btn, Field, Input, Select, Modal, Tag, ErrorBox, timeVN, dateVN } from '../components/ui';

export default function SettingsPage() {
  const { me } = useSession();
  return (
    <>
      <PageHeader title="Cài đặt" />
      <div className="grid lg:grid-cols-2 gap-4">
        <BotCard />
        <WorkHoursCard />
        <div className="lg:col-span-2"><SurgeCard /></div>
        <PasswordCard />
        {me!.role === 'admin' && <div className="lg:col-span-2"><UsersCard /></div>}
      </div>
    </>
  );
}

function BotCard() {
  const s = useBotStatus();
  const ok = s?.lastSeenAt && Date.now() - Date.parse(s.lastSeenAt) < 8 * 60_000;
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

/** [Giờ hoạt động] Giờ hoạt động VietGo: tài xế báo "online [mã] full time / cả ngày" = làm cả khung này. */
function WorkHoursCard() {
  const { me } = useSession();
  const s = useOpsSettings();
  const isAdmin = me!.role === 'admin';
  const [start, setStart] = useState(''); const [end, setEnd] = useState('');
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s.ready) { setStart(s.workStart); setEnd(s.workEnd); } }, [s.ready, s.workStart, s.workEnd]);
  const lbl = (t: string) => { const [h, m] = (t || '').split(':'); return !h ? '' : m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`; };
  async function save() {
    setErr(null); setMsg(null); setBusy(true);
    try { await saveWorkHours(me!, start, end); setMsg('Đã lưu. Bot nhận giờ mới trong khoảng 2 phút.'); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-medium">Giờ hoạt động VietGo</h2>
      <p className="text-sm text-slate-500">
        Hiện tại: <b className="text-slate-800">{lbl(s.workStart)} – {lbl(s.workEnd)}</b>. Tài xế điểm danh “online [4 số] full time” hoặc “cả ngày”
        được hiểu là làm cả khung này (tới giờ kết thúc thì tự offline). Tài xế hỏi bot “VietGo làm mấy giờ” thì bot trả lời theo giờ này.
      </p>
      <ErrorBox error={err} />{msg && <div className="text-sm text-emerald-700">{msg}</div>}
      {isAdmin ? (<>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bắt đầu"><Input type="time" value={start} onChange={e => setStart(e.target.value)} /></Field>
          <Field label="Kết thúc"><Input type="time" value={end} onChange={e => setEnd(e.target.value)} /></Field>
        </div>
        <Btn onClick={save} disabled={busy || !start || !end || (start === s.workStart && end === s.workEnd)}>Lưu giờ hoạt động</Btn>
      </>) : <p className="text-xs text-slate-400">Chỉ Quản trị đổi được giờ hoạt động.</p>}
    </Card>
  );
}

/** [Mưa - giờ đêm - thanh tra] Nút bật trời mưa + hệ số giá, giờ đêm, ban thanh tra. Bot nhận trong khoảng 2 phút. */
function SurgeCard() {
  const { me } = useSession();
  const s = useOpsSettings();
  const isAdmin = me!.role === 'admin';
  const [f, setF] = useState({ rainMultiplier: '1.3', nightOn: true, nightStart: '22:00', nightEnd: '23:59', nightMultiplier: '1.5', nightNoticeMin: '20', inspectOn: true, inspectWindows: '09:00-12:00,15:00-22:00', inspectTagAll: false });
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fromServer = () => ({
    rainMultiplier: String(s.rainMultiplier), nightOn: !!s.nightOn, nightStart: s.nightStart, nightEnd: s.nightEnd, nightMultiplier: String(s.nightMultiplier),
    nightNoticeMin: String(s.nightNoticeMin), inspectOn: !!s.inspectOn, inspectWindows: s.inspectWindows, inspectTagAll: !!s.inspectTagAll,
  });
  const serverKey = JSON.stringify(fromServer());
  useEffect(() => { if (s.ready) setF(fromServer()); }, [s.ready, serverKey]);
  const changed = JSON.stringify(f) !== serverKey;
  const pct = (m: any) => { const n = Number(String(m).replace(',', '.')); return Number.isFinite(n) && n >= 1 ? `${Math.round((n - 1) * 100)}%` : '–'; };
  const lbl = (t: string) => { const [h, m] = (t || '').split(':'); return !h ? '' : m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`; };
  const num = (x: string) => Number(String(x).replace(',', '.'));

  async function toggleRain() {
    const on = !s.rainOn;
    if (on && !confirm(`Bật TRỜI MƯA (giá x${s.rainMultiplier}, tăng ${pct(s.rainMultiplier)})?\nBot sẽ gửi tin @All động viên anh em vào các nhóm Zalo trong khoảng 2 phút.`)) return;
    setErr(null); setMsg(null); setBusy(true);
    try { await setRainOn(me!, on, Number(s.rainMultiplier)); setMsg(on ? 'Đã BẬT trời mưa. Bot báo @All vào các nhóm trong khoảng 2 phút.' : 'Đã TẮT trời mưa (bot không báo gì).'); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  async function save() {
    setErr(null); setMsg(null); setBusy(true);
    try {
      await saveSurgeSettings(me!, { ...f, rainMultiplier: num(f.rainMultiplier), nightMultiplier: num(f.nightMultiplier), nightNoticeMin: num(f.nightNoticeMin) });
      setMsg('Đã lưu. Bot nhận cài đặt mới trong khoảng 2 phút.');
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const box = 'h-4 w-4 rounded border-slate-300';
  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">Giá mưa, giờ đêm &amp; Ban thanh tra</h2>
        {s.rainOn ? <Tag tone="sky">🌧️ Đang bật trời mưa: x{s.rainMultiplier} (+{pct(s.rainMultiplier)})</Tag> : <Tag>Trời mưa: đang tắt</Tag>}
      </div>
      <ErrorBox error={err} />{msg && <div className="text-sm text-emerald-700">{msg}</div>}

      <div className="rounded-lg border border-slate-200 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <b>🌧️ Trời mưa</b>
            <p className="text-slate-500">Bật: bot gửi tin @All động viên anh em vào các nhóm, giá tăng theo hệ số dưới. Tắt: bot không báo gì.</p>
          </div>
          {isAdmin && <Btn variant={s.rainOn ? 'outline' : 'primary'} onClick={toggleRain} disabled={busy || !s.ready}>{s.rainOn ? 'TẮT trời mưa' : 'BẬT trời mưa'}</Btn>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label={`Hệ số giá mưa (tăng ${pct(f.rainMultiplier)})`}><Input inputMode="decimal" value={f.rainMultiplier} onChange={set('rainMultiplier')} disabled={!isAdmin} /></Field>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 p-3 space-y-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className={box} checked={f.nightOn} onChange={set('nightOn')} disabled={!isAdmin} /><b>🌙 Giờ đêm</b></label>
        <p className="text-sm text-slate-500">Hiện tại: {s.nightOn ? <>từ <b className="text-slate-800">{lbl(s.nightStart)} – {lbl(s.nightEnd)}</b>, giá x{s.nightMultiplier} (+{pct(s.nightMultiplier)}), bot báo @All trước {s.nightNoticeMin} phút.</> : 'đang tắt.'}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Bắt đầu"><Input type="time" value={f.nightStart} onChange={set('nightStart')} disabled={!isAdmin || !f.nightOn} /></Field>
          <Field label="Kết thúc"><Input type="time" value={f.nightEnd} onChange={set('nightEnd')} disabled={!isAdmin || !f.nightOn} /></Field>
          <Field label={`Hệ số giá đêm (tăng ${pct(f.nightMultiplier)})`}><Input inputMode="decimal" value={f.nightMultiplier} onChange={set('nightMultiplier')} disabled={!isAdmin || !f.nightOn} /></Field>
          <Field label="Báo trước (phút)"><Input type="number" min={0} max={120} value={f.nightNoticeMin} onChange={set('nightNoticeMin')} disabled={!isAdmin || !f.nightOn} /></Field>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 p-3 space-y-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className={box} checked={f.inspectOn} onChange={set('inspectOn')} disabled={!isAdmin} /><b>🕵️ Ban thanh tra VietGo</b></label>
        <p className="text-sm text-slate-500">
          Mỗi ngày bot gửi 1 tin kèm ảnh vào giờ ngẫu nhiên trong mỗi khung. Bot xem thời tiết Nghi Sơn lúc đó: đang mưa thì thanh tra thùng giao đồ ăn và đơn ngoài;
          không mưa thì thanh tra đồng phục, thùng giao đồ ăn và đơn ngoài nền tảng. Ảnh lấy trong thư mục <code>zalobot/anh_thanh_tra</code> trên máy chạy bot.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Khung giờ (cách nhau dấu phẩy)"><Input value={f.inspectWindows} onChange={set('inspectWindows')} disabled={!isAdmin || !f.inspectOn} placeholder="09:00-12:00,15:00-22:00" /></Field>
          <label className="flex items-center gap-2 text-sm sm:mt-6"><input type="checkbox" className={box} checked={f.inspectTagAll} onChange={set('inspectTagAll')} disabled={!isAdmin || !f.inspectOn} />Tag @All trong tin thanh tra</label>
        </div>
      </div>

      {isAdmin ? <Btn onClick={save} disabled={busy || !changed}>Lưu cài đặt</Btn> : <p className="text-xs text-slate-400">Chỉ Quản trị bật mưa và đổi được các cài đặt này.</p>}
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
  const [del, setDel] = useState<U | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<{ users: U[] }>('/api/v2/users').then(r => setUsers(r.users)).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  async function save() {
    setErr(null);
    try { await api('/api/v2/users', edit); setEdit(null); load(); } catch (x: any) { setErr(x.message); }
  }
  async function toggleLock(u: U) {
    const locking = !!u.legacy || u.isActive;
    if (locking && !confirm(`Khoá tài khoản ${u.displayName} (${u.username})?\nNgười này sẽ bị đăng xuất và không đăng nhập được nữa cho tới khi mở khoá.`)) return;
    setErr(null); setBusyId(u.id);
    try { await api('/api/v2/users', { action: locking ? 'lock' : 'unlock', id: u.id }); load(); } catch (x: any) { setErr(x.message); } finally { setBusyId(null); }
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
          <div className="flex flex-wrap gap-2">
            {u.role === 'manager' && <Btn variant="outline" onClick={() => { setErr(null); setReset(u); }}><KeyRound size={14} />Đặt lại mật khẩu</Btn>}
            {!u.legacy && u.role === 'manager' && <Btn variant="ghost" onClick={() => { setErr(null); setEdit(u); }}><Pencil size={14} />Sửa</Btn>}
            {u.role === 'manager' && u.id !== me?.uid && <Btn variant="outline" disabled={busyId === u.id} className={!u.legacy && !u.isActive ? '!text-emerald-700' : '!text-amber-700'} onClick={() => toggleLock(u)}>{!u.legacy && !u.isActive ? <><LockOpen size={14} />Mở khoá</> : <><Lock size={14} />Khoá</>}</Btn>}
            {u.role === 'manager' && u.id !== me?.uid && <Btn variant="outline" className="!text-rose-600" onClick={() => { setErr(null); setDel(u); }}><Trash2 size={14} />Xoá</Btn>}
          </div>
        </li>
      ))}</ul>
      <p className="px-4 py-3 text-xs text-slate-500">Quản trị: toàn quyền, quản lý tài khoản, xoá được hồ sơ và khoản chi, đánh dấu "không làm thường xuyên". Quản lý: xem Tổng quan và Điểm danh hằng ngày, thêm/sửa tài xế, sửa điểm danh, thu chi; không xoá được, không quản lý tài khoản. Chỉ đặt lại được mật khẩu cho tài khoản Quản lý; Quản trị tự đổi mật khẩu ở mục "Đổi mật khẩu của tôi". Khoá: người đó bị đăng xuất ngay (trong vòng 1 phút) và không đăng nhập được, mở khoá lại được. Xoá: mất hẳn tài khoản, không khôi phục được. Chỉ khoá / xoá được tài khoản Quản lý. Tài khoản web cũ: bấm "Đặt lại mật khẩu" là chuyển sang web mới ngay.</p>
      {del && <DeleteUserModal user={del} onClose={() => setDel(null)} onDone={() => { setDel(null); load(); }} />}
      {reset && <ResetPasswordModal user={reset} onClose={() => setReset(null)} onDone={load} />}
      {edit && (
        <Modal title={edit.id ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={() => setEdit(null)} footer={<><Btn variant="ghost" onClick={() => setEdit(null)}>Huỷ</Btn><Btn onClick={save}>Lưu</Btn></>}>
          <ErrorBox error={err} />
          <div className="space-y-3">
            <Field label="Tên hiển thị"><Input value={edit.displayName || ''} onChange={e => setEdit({ ...edit, displayName: e.target.value })} /></Field>
            <Field label="Tên đăng nhập"><Input value={edit.username || ''} onChange={e => setEdit({ ...edit, username: e.target.value.toLowerCase() })} /></Field>
            <Field label="Quyền"><Select value={edit.role} disabled={edit.id === me?.uid} onChange={e => setEdit({ ...edit, role: e.target.value as U['role'] })}><option value="manager">Quản lý</option><option value="admin">Quản trị</option></Select></Field>
            {!edit.id && <Field label="Mật khẩu ban đầu (ít nhất 8 ký tự)" hint="Người dùng sẽ phải đổi mật khẩu ở lần đăng nhập đầu."><Input type="text" value={edit.password || ''} onChange={e => setEdit({ ...edit, password: e.target.value })} autoComplete="new-password" /></Field>}
            {edit.id && <p className="text-xs text-slate-500">Đổi mật khẩu, khoá, xoá: dùng các nút ở danh sách.</p>}
          </div>
        </Modal>
      )}
    </Card>
  );
}

function ResetPasswordModal({ user, onClose, onDone }: { user: U; onClose: () => void; onDone: () => void }) {
  const { api } = useSession();
  const [pw, setPw] = useState(tempPassword);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function save() {
    setErr(null); setBusy(true);
    try {
      await api('/api/v2/users', { id: user.id, username: user.username, displayName: user.displayName, role: 'manager', isActive: user.legacy ? true : user.isActive, password: pw });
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
            <div className="flex flex-wrap gap-2"><Input type="text" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" className="num" /><Btn variant="outline" onClick={() => setPw(tempPassword())}>Tạo khác</Btn></div>
          </Field>
        </div>
      )}
    </Modal>
  );
}
function DeleteUserModal({ user, onClose, onDone }: { user: U; onClose: () => void; onDone: () => void }) {
  const { api } = useSession();
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setErr(null); setBusy(true);
    try { await api('/api/v2/users', { action: 'delete', id: user.id, confirmUsername: typed }); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Xoá tài khoản · ${user.displayName}`} onClose={onClose}
      footer={<><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn variant="danger" onClick={go} disabled={busy || typed.trim().toLowerCase() !== user.username}>{busy ? 'Đang xoá…' : 'Xoá hẳn'}</Btn></>}>
      <ErrorBox error={err} />
      <div className="space-y-3 text-sm">
        <p className="rounded-lg bg-rose-50 text-rose-800 px-3 py-2">Xoá hẳn tài khoản <b>{user.username}</b>, kể cả bản ở web cũ. Người này bị đăng xuất và không đăng nhập lại được. <b>Không khôi phục được</b>; muốn cho vào lại phải tạo tài khoản mới. Nếu chỉ tạm ngừng, hãy dùng nút <b>Khoá</b>.</p>
        <Field label={`Gõ "${user.username}" để xác nhận`}><Input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" /></Field>
      </div>
    </Modal>
  );
}