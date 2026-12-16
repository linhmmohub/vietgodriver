import { useMemo, useState } from 'react';
import { Plus, Search, AlertTriangle } from 'lucide-react';
import { useDrivers, useDriverAttendance, saveDriver, setResigned, nextDriverCode } from '../lib/data';
import { useSession } from '../lib/session';
import { DriverUniformPanel } from '../components/UniformParts';
import { Card, PageHeader, Btn, Input, Select, Field, Modal, Tag, Empty, money, dateVN, timeVN, StatusPill, ErrorBox } from '../components/ui';
import { isActiveDriver, isResigned, attendanceCode, digits, AREAS, type Driver } from '../../shared/model';

type Group = 'active' | 'exempt' | 'pending' | 'resigned' | 'revoked' | 'all';
const groupOf = (d: Driver): Group =>
  d.isRevoked ? 'revoked' : isResigned(d) ? 'resigned' : d.approvalStatus === 'pending' ? 'pending' : isActiveDriver(d) ? 'active' : 'all';

const inGroup = (d: Driver, g: Group) => g === 'all' || (g === 'exempt' ? isActiveDriver(d) && !!d.attendanceExempt : groupOf(d) === g);

export default function Drivers() {
  const drivers = useDrivers();
  const [group, setGroup] = useState<Group>('active');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Driver | 'new' | null>(null);

  const dupTails = useMemo(() => {
    const m = new Map<string, Driver[]>();
    drivers.rows.filter(isActiveDriver).forEach(d => { const t = attendanceCode(d); if (t) m.set(t, [...(m.get(t) || []), d]); });
    return [...m.entries()].filter(([, v]) => v.length > 1);
  }, [drivers.rows]);

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return drivers.rows
      .filter(d => inGroup(d, group))
      .filter(d => !s || `${d.name} ${d.phone} ${d.code} ${d.licensePlate}`.toLowerCase().includes(s))
      .sort((a, b) => String(a.code).localeCompare(String(b.code), 'vi', { numeric: true }));
  }, [drivers.rows, group, search]);

  const count = (g: Group) => drivers.rows.filter(d => inGroup(d, g)).length;

  return (
    <>
      <PageHeader title="Tài xế" sub="Hồ sơ, mã điểm danh Zalo (4 số đuôi SĐT), biển số." actions={<Btn onClick={() => setEditing('new')}><Plus size={16} />Thêm tài xế</Btn>} />
      {dupTails.length > 0 && (
        <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800 flex gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div>Trùng mã điểm danh: {dupTails.map(([t, v]) => `${t} (${v.map(d => d.name).join(', ')})`).join('; ')}. Bot không phân biệt được các tài xế này khi họ nhắn “online{dupTails[0][0]}”.</div>
        </div>
      )}
      <Card className="p-3 mb-3 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Tìm tên, SĐT, mã, biển số" value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {([['active', 'Đang hoạt động'], ['exempt', 'Không làm thường xuyên'], ['pending', 'Chờ duyệt'], ['resigned', 'Đã nghỉ'], ['revoked', 'Thu hồi'], ['all', 'Tất cả']] as [Group, string][]).map(([g, l]) => (
            <button key={g} onClick={() => setGroup(g)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${group === g ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l} <span className="opacity-70 num">{count(g)}</span></button>
          ))}
        </div>
      </Card>
      <Card className="overflow-hidden">
        {list.length === 0 ? <Empty>{drivers.ready ? 'Không có tài xế.' : 'Đang tải…'}</Empty> : (<>
          {/* Điện thoại: mỗi tài xế một thẻ, bấm để mở hồ sơ */}
          <ul className="sm:hidden divide-y divide-slate-100">
            {list.map(d => {
              const debt = (d.uniformFeeRequired || 0) - (d.uniformFeePaid || 0);
              const g = groupOf(d);
              return (
                <li key={d.id}>
                  <button onClick={() => setEditing(d)} className="w-full text-left px-4 py-3 active:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><div className="font-medium text-slate-900">{d.name}</div>
                        <div className="text-xs text-slate-500 num">{d.code} · {d.phone} · mã <b className="font-medium text-slate-700">{attendanceCode(d)}</b>{d.zaloUserId && <span className="ml-1 text-emerald-600 whitespace-nowrap">● gắn Zalo</span>}</div></div>
                      <div className="shrink-0">{g === 'active' && d.attendanceExempt ? <Tag tone="amber">Không thường xuyên</Tag> : g === 'active' ? <Tag tone="emerald">{d.workingType === 'parttime' ? 'Bán thời gian' : 'Toàn thời gian'}</Tag> : g === 'pending' ? <Tag tone="amber">Chờ duyệt</Tag> : g === 'revoked' ? <Tag tone="rose">Thu hồi</Tag> : <Tag>Đã nghỉ</Tag>}</div>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">{d.licensePlate || 'Chưa có biển số'}{debt > 0 && <span className="ml-2 text-rose-600">Nợ cọc {money(debt)}</span>}</div>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 text-left">
                <tr><th className="px-4 py-2.5 font-medium">Mã</th><th className="px-3 font-medium">Họ tên</th><th className="px-3 font-medium">SĐT</th><th className="px-3 font-medium">Mã Zalo</th><th className="px-3 font-medium hidden md:table-cell">Biển số</th><th className="px-3 font-medium hidden md:table-cell">Cọc</th><th className="px-3 font-medium">Tình trạng</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map(d => {
                  const debt = (d.uniformFeeRequired || 0) - (d.uniformFeePaid || 0);
                  const g = groupOf(d);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setEditing(d)}>
                      <td className="px-4 py-2.5 num text-slate-500">{d.code}</td>
                      <td className="px-3 font-medium text-slate-900">{d.name}</td>
                      <td className="px-3 num">{d.phone}</td>
                      <td className="px-3 num font-medium">{attendanceCode(d)}{d.zaloUserId && <span title={`Đã gắn Zalo: ${d.zaloBoundName || ''}`} className="ml-1 text-emerald-600 text-xs">● gắn</span>}</td>
                      <td className="px-3 hidden md:table-cell">{d.licensePlate || '–'}</td>
                      <td className="px-3 hidden md:table-cell num">{debt > 0 ? <span className="text-rose-600">Nợ {money(debt)}</span> : money(d.uniformFeePaid)}</td>
                      <td className="px-3">{g === 'active' && d.attendanceExempt ? <Tag tone="amber">Không làm thường xuyên</Tag> : g === 'active' ? <Tag tone="emerald">{d.workingType === 'parttime' ? 'Bán thời gian' : 'Toàn thời gian'}</Tag> : g === 'pending' ? <Tag tone="amber">Chờ duyệt</Tag> : g === 'revoked' ? <Tag tone="rose">Thu hồi</Tag> : <Tag>Đã nghỉ{(d as any).resignedAt ? ' ' + dateVN(String((d as any).resignedAt).slice(0, 10)) : ''}</Tag>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>)}
      </Card>
      {editing && <DriverModal driver={editing === 'new' ? null : editing} all={drivers.rows} onClose={() => setEditing(null)} />}
    </>
  );
}

const blank = (code: string): Partial<Driver> => ({
  code, name: '', phone: '', licensePlate: '', joinDate: new Date().toISOString().slice(0, 10), workingType: 'fulltime', approvalStatus: 'approved',
  hasShirt: false, shirtSize: 'L', shirtQuantity: 0, hasHelmet: false, helmetQuantity: 0, hasDeliveryBox: false, boxQuantity: 0,
  uniformFeeRequired: 500000, uniformFeePaid: 0, isRevoked: false, refundAmount: 0, generalNote: '',
});

function DriverModal({ driver, all, onClose }: { driver: Driver | null; all: Driver[]; onClose(): void }) {
  const { me, api } = useSession();
  const isAdmin = me!.role === 'admin';
  const [tab, setTab] = useState<'profile' | 'uniform' | 'history'>('profile');
  const [f, setF] = useState<Partial<Driver>>(() => driver ? { ...driver } : blank(nextDriverCode(all)));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Driver, v: unknown) => setF(x => ({ ...x, [k]: v }));
  const num = (k: keyof Driver) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value.replace(/\D/g, '')) || 0);

  async function save() {
    setErr(null);
    if (!f.name?.trim()) return setErr('Nhập họ tên.');
    const phone = digits(f.phone);
    if (phone.length < 9) return setErr('Số điện thoại chưa đúng.');
    const clash = all.find(d => d.id !== driver?.id && isActiveDriver(d) && attendanceCode(d) === phone.slice(-4));
    if (clash && !confirm(`Mã điểm danh ${phone.slice(-4)} trùng với ${clash.name}. Vẫn lưu?`)) return;
    if (all.some(d => d.id !== driver?.id && d.code === f.code)) return setErr(`Mã ${f.code} đã có người dùng.`);
    setBusy(true);
    try {
      const { id: _i, ...rest } = f as Driver;
      const data = { ...rest, id: driver?.id, name: f.name!.trim(), hasShirt: (f.shirtQuantity || 0) > 0, hasHelmet: (f.helmetQuantity || 0) > 0, hasDeliveryBox: (f.boxQuantity || 0) > 0 };
      if (isAdmin) {
        await saveDriver(me!, data, !driver);
      } else {
        // Quản lý: gửi yêu cầu, hồ sơ thật chưa đổi cho tới khi Quản trị duyệt (giống web cũ).
        await api('/api/v2/driver-requests', { action: 'submit', isNew: !driver, driver: data });
        alert('Đã gửi yêu cầu lên Quản trị duyệt. Hồ sơ hiện tại chưa thay đổi.');
      }
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const resigned = !!driver && isResigned(driver);
  async function toggleResign() {
    if (!driver) return;
    if (!resigned) {
      const reason = prompt(`Cho ${driver.name} nghỉ việc? Hồ sơ vẫn được giữ, chỉ ẩn khỏi điểm danh và bot Zalo.\nLý do (có thể bỏ trống):`, '');
      if (reason === null) return;
      await setResigned(me!, driver, true, reason.trim());
    } else {
      if (!confirm(`Cho ${driver.name} đi làm lại? Tài xế sẽ hiện lại trong điểm danh và bot Zalo.`)) return;
      await setResigned(me!, driver, false);
    }
    onClose();
  }

  return (
    <Modal wide title={driver ? `${driver.code} · ${driver.name}` : 'Thêm tài xế'} onClose={onClose}
      footer={<>
        {driver && isAdmin && <Btn variant="outline" className={`mr-auto ${resigned ? '' : '!text-rose-600'}`} onClick={toggleResign}>{resigned ? 'Cho đi làm lại' : 'Cho nghỉ việc'}</Btn>}
        <Btn variant="ghost" onClick={onClose}>Đóng</Btn><Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : isAdmin ? 'Lưu' : 'Gửi duyệt'}</Btn>
      </>}>
      <div className="flex gap-1 mb-4 border-b border-slate-200 -mt-1">
        {([['profile', 'Hồ sơ'], ['uniform', 'Đồng phục & cọc'], ...(driver ? [['history', 'Lịch sử điểm danh']] : [])] as [typeof tab, string][]).map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm -mb-px border-b-2 ${tab === t ? 'border-amber-500 text-slate-900 font-medium' : 'border-transparent text-slate-500'}`}>{l}</button>
        ))}
      </div>
      <ErrorBox error={err} />
      {tab === 'profile' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Họ tên"><Input value={f.name || ''} onChange={e => set('name', e.target.value)} /></Field>
          <Field label="Mã tài xế"><Input value={f.code || ''} onChange={e => set('code', e.target.value.toUpperCase())} /></Field>
          <Field label="Số điện thoại" hint={`Mã điểm danh Zalo: ${digits(f.phone).slice(-4) || '----'}`}><Input inputMode="tel" value={f.phone || ''} onChange={e => set('phone', e.target.value)} /></Field>
          <Field label="Biển số xe"><Input value={f.licensePlate || ''} onChange={e => set('licensePlate', e.target.value.toUpperCase())} /></Field>
          <Field label="Ngày vào làm"><Input type="date" value={f.joinDate || ''} onChange={e => set('joinDate', e.target.value)} /></Field>
          <Field label="Hình thức">
            <Select value={f.workingType || 'fulltime'} onChange={e => set('workingType', e.target.value)}>
              <option value="fulltime">Toàn thời gian</option><option value="parttime">Bán thời gian</option>{isAdmin && <option value="resigned">Đã nghỉ việc</option>}
            </Select>
          </Field>
          {isAdmin ? (
            <Field label="Duyệt hồ sơ">
              <Select value={f.approvalStatus || 'approved'} onChange={e => set('approvalStatus', e.target.value)}>
                <option value="approved">Chính thức</option><option value="pending">Chờ duyệt</option><option value="rejected">Từ chối</option>
              </Select>
            </Field>
          ) : (
            <div className="self-end rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Bấm “Gửi duyệt”: thay đổi chỉ có hiệu lực sau khi Quản trị duyệt.</div>
          )}
          <Field label="Khu vực / nhóm Zalo" hint="Bot nhắc 08:30 và chốt 09:00 theo nhóm này">
            <Select value={f.area || ''} onChange={e => set('area', e.target.value)}>
              <option value="">Chưa chọn (bot tự xác định theo nhóm Zalo)</option>{AREAS.map(a => <option key={a} value={a}>{a}</option>)}
            </Select>
          </Field>
          <Field label="Tên Zalo (nếu khác tên thật)"><Input value={f.zaloName || ''} onChange={e => set('zaloName', e.target.value)} /></Field>
          {driver && <ZaloBinding driver={driver} isAdmin={isAdmin} onDone={onClose} />}
          {driver && !resigned && <ExemptToggle driver={driver} isAdmin={isAdmin} onDone={onClose} />}
          {resigned && <div className="sm:col-span-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">Đã nghỉ việc{(driver as any).resignedAt ? ' từ ' + dateVN(String((driver as any).resignedAt).slice(0, 10)) : ''}{(driver as any).resignedReason ? ': ' + (driver as any).resignedReason : ''}. Không hiện trong điểm danh và bot Zalo.</div>}
          <div className="sm:col-span-2"><Field label="Ghi chú"><Input value={f.generalNote || ''} onChange={e => set('generalNote', e.target.value)} /></Field></div>
        </div>
      )}
      {tab === 'uniform' && (
        <div className="space-y-4">
          {driver ? <DriverUniformPanel driver={driver} /> : <div className="rounded-lg bg-amber-50 text-amber-800 text-sm px-3 py-2">Lưu hồ sơ trước, sau đó cấp đồ và thu cọc tại đây hoặc ở trang Đồng phục & cọc.</div>}
          <details className="rounded-lg border border-slate-200 p-3" open={!driver}>
          <summary className="text-sm font-medium text-slate-600 cursor-pointer">Dữ liệu cũ trong hồ sơ (sửa tay, bấm Lưu hồ sơ)</summary>
          <div className="space-y-4 mt-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Số áo"><Input inputMode="numeric" value={f.shirtQuantity ?? 0} onChange={num('shirtQuantity')} /></Field>
            <Field label="Size áo"><Select value={f.shirtSize || 'L'} onChange={e => set('shirtSize', e.target.value)}>{['S', 'M', 'L', 'XL', 'XXL', '3XL'].map(s => <option key={s}>{s}</option>)}</Select></Field>
            <Field label="Số mũ"><Input inputMode="numeric" value={f.helmetQuantity ?? 0} onChange={num('helmetQuantity')} /></Field>
            <Field label="Số thùng"><Input inputMode="numeric" value={f.boxQuantity ?? 0} onChange={num('boxQuantity')} /></Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Cọc phải thu (đ)"><Input inputMode="numeric" value={(f.uniformFeeRequired || 0).toLocaleString('vi-VN')} onChange={num('uniformFeeRequired')} /></Field>
            <Field label="Cọc đã thu (đ)"><Input inputMode="numeric" value={(f.uniformFeePaid || 0).toLocaleString('vi-VN')} onChange={num('uniformFeePaid')} /></Field>
            <Field label="Còn nợ"><div className={`py-2 text-sm font-medium num ${(f.uniformFeeRequired || 0) > (f.uniformFeePaid || 0) ? 'text-rose-600' : 'text-emerald-600'}`}>{money(Math.max(0, (f.uniformFeeRequired || 0) - (f.uniformFeePaid || 0)))}</div></Field>
          </div>
          <div className={`rounded-lg border p-3 space-y-3 ${f.isRevoked ? 'border-rose-200 bg-rose-50' : 'border-slate-200'}`}>
            <label className="flex items-center justify-between text-sm font-medium">Thu hồi đồng phục (vi phạm / nghỉ việc)<input type="checkbox" className="h-5 w-5 accent-rose-600" checked={!!f.isRevoked} onChange={e => set('isRevoked', e.target.checked)} /></label>
            {f.isRevoked && (
              <div className="grid sm:grid-cols-3 gap-3">
                <Field label="Ngày thu hồi"><Input type="date" value={f.revocationDate || ''} onChange={e => set('revocationDate', e.target.value)} /></Field>
                <Field label="Hoàn lại (đ)"><Input inputMode="numeric" value={(f.refundAmount || 0).toLocaleString('vi-VN')} onChange={num('refundAmount')} /></Field>
                <Field label="Lý do"><Input value={f.revocationReasonDetail || ''} onChange={e => set('revocationReasonDetail', e.target.value)} /></Field>
              </div>
            )}
          </div>
          </div>
          </details>
        </div>
      )}
      {tab === 'history' && driver && <History driverId={driver.id} />}
    </Modal>
  );
}

/** Zalo đã gắn: chỉ tài khoản này được điểm danh bằng mã của tài xế (chống điểm danh hộ). */
function ZaloBinding({ driver, isAdmin, onDone }: { driver: Driver; isAdmin: boolean; onDone(): void }) {
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const bound = !!driver.zaloUserId;
  async function unbind() {
    if (!confirm(`Gỡ gắn Zalo "${driver.zaloBoundName || driver.zaloUserId}" khỏi ${driver.name}?\nLần điểm danh tiếp theo bằng mã ${attendanceCode(driver)} sẽ gắn Zalo của người nhắn.`)) return;
    setBusy(true);
    try { await api('/api/v2/driver-requests', { action: 'unbindZalo', driverId: driver.id }); onDone(); }
    catch (e: any) { alert(e.message); } finally { setBusy(false); }
  }
  return (
    <div className={`sm:col-span-2 rounded-lg px-3 py-2 text-sm flex flex-wrap items-center gap-2 ${bound ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-100 text-slate-600'}`}>
      <div className="flex-1 min-w-48">
        {bound ? (
          <>Zalo đã gắn: <b className="font-medium">{driver.zaloBoundName || 'Không rõ tên'}</b> <span className="text-xs text-emerald-700 num">· ID {driver.zaloUserId}{driver.zaloBoundAt ? ` · từ ${dateVN(String(driver.zaloBoundAt).slice(0, 10))} ${timeVN(String(driver.zaloBoundAt))}` : ''}</span>
            <div className="text-xs text-emerald-700">Chỉ Zalo này được điểm danh bằng mã {attendanceCode(driver)}. Người khác dùng mã sẽ bị chặn.</div></>
        ) : (
          <>Chưa gắn Zalo. Lần đầu tài xế nhắn “online{attendanceCode(driver)}”, bot gắn Zalo của người nhắn vào hồ sơ này.</>
        )}
      </div>
      {bound && isAdmin && <Btn variant="outline" className="!text-rose-600" disabled={busy} onClick={unbind}>{busy ? 'Đang gỡ…' : 'Gỡ gắn Zalo'}</Btn>}
    </div>
  );
}

/** Danh sách "không làm thường xuyên": miễn điểm danh bắt buộc cho tới khi Quản trị bỏ ra. */
function ExemptToggle({ driver, isAdmin, onDone }: { driver: Driver; isAdmin: boolean; onDone(): void }) {
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const on = !!driver.attendanceExempt;
  async function toggle() {
    let reason = '';
    if (!on) {
      const r = prompt(`Đưa ${driver.name} vào danh sách KHÔNG LÀM THƯỜNG XUYÊN?\nBot sẽ không nhắc lúc 8:30 và không khoá nhận đơn lúc 9:00. Khi tài xế điểm danh vẫn ghi nhận bình thường.\nLý do (có thể bỏ trống):`, '');
      if (r === null) return;
      reason = r.trim();
    } else if (!confirm(`Bỏ ${driver.name} khỏi danh sách không làm thường xuyên?\nTừ ngày mai tài xế phải điểm danh / báo nghỉ trước 9:00 như mọi người.`)) return;
    setBusy(true);
    try { await api('/api/v2/driver-requests', { action: 'setExempt', driverId: driver.id, exempt: !on, reason }); onDone(); }
    catch (e: any) { alert(e.message); } finally { setBusy(false); }
  }
  return (
    <div className={`sm:col-span-2 rounded-lg px-3 py-2 text-sm flex flex-wrap items-center gap-2 ${on ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-600'}`}>
      <div className="flex-1 min-w-48">
        {on ? (
          <>Không làm thường xuyên: <b className="font-medium">miễn điểm danh</b>{driver.exemptReason ? ` (${driver.exemptReason})` : ''}
            <div className="text-xs text-amber-700">Không bị nhắc 8:30, không bị khoá 9:00. {driver.exemptBy ? `${driver.exemptBy} thêm` : ''}{driver.exemptAt ? ` ngày ${dateVN(String(driver.exemptAt).slice(0, 10))}` : ''}.</div></>
        ) : (
          <>Đang phải điểm danh / báo nghỉ hằng ngày trước 9:00.</>
        )}
      </div>
      {isAdmin && <Btn variant="outline" className={on ? '' : '!text-amber-700'} disabled={busy} onClick={toggle}>{busy ? 'Đang lưu…' : on ? 'Bỏ khỏi danh sách' : 'Không làm thường xuyên'}</Btn>}
    </div>
  );
}
function History({ driverId }: { driverId: string }) {
  const { rows, ready } = useDriverAttendance(driverId);
  const list = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const worked = rows.filter(r => r.status === 'on_duty' || r.status === 'off_duty').length;
  const late = rows.filter(r => r.late).length;
  if (!ready) return <Empty>Đang tải…</Empty>;
  return (
    <>
      <div className="text-sm text-slate-600 mb-3">{worked} ngày đi làm · {late} lần trễ · {rows.filter(r => r.status === 'emergency_leave').length} lần báo nghỉ · {rows.filter(r => r.status === 'absent').length} lần vắng</div>
      {list.length === 0 ? <Empty>Chưa có dữ liệu.</Empty> : (
        <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
          {list.map(r => (
            <tr key={r.id}><td className="py-2 num text-slate-500">{dateVN(r.date)}</td><td><StatusPill status={r.status} /></td><td className="num">{timeVN(r.checkInTime)} – {timeVN(r.checkOutTime)}</td><td className="text-slate-500 truncate max-w-48">{r.note}</td></tr>
          ))}
        </tbody></table>
      )}
    </>
  );
}
