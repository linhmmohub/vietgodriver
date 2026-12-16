import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useDrivers } from '../lib/data';
import { useSession } from '../lib/session';
import { Card, PageHeader, Btn, Tag, Empty, ErrorBox, dateVN, money } from '../components/ui';
import type { Driver } from '../../shared/model';

type Req = {
  id: string; type: 'driver_create' | 'driver_update'; status: 'pending' | 'approved' | 'rejected';
  driver: Partial<Driver>; changes?: Record<string, unknown>;
  submittedBy?: { id: string; displayName: string }; createdAt: string;
  reviewedAt?: string; reviewedBy?: { displayName: string }; reviewNote?: string;
};

const LABELS: Record<string, string> = {
  name: 'Họ tên', code: 'Mã', phone: 'SĐT', licensePlate: 'Biển số', joinDate: 'Ngày vào làm', workingType: 'Hình thức', area: 'Khu vực',
  zaloName: 'Tên Zalo', generalNote: 'Ghi chú', shirtQuantity: 'Số áo', shirtSize: 'Size áo', helmetQuantity: 'Số mũ',
  boxQuantity: 'Số thùng', uniformFeeRequired: 'Cọc phải thu', uniformFeePaid: 'Cọc đã thu', isRevoked: 'Thu hồi',
  revocationDate: 'Ngày thu hồi', refundAmount: 'Hoàn lại', revocationReasonDetail: 'Lý do thu hồi',
};
const MONEY = new Set(['uniformFeeRequired', 'uniformFeePaid', 'refundAmount']);
const HIDDEN = new Set(['hasShirt', 'hasHelmet', 'hasDeliveryBox', 'id', 'secretCode', 'customItems', 'otherItems']);
const show = (k: string, v: unknown) =>
  v === true ? 'Có' : v === false ? 'Không' : MONEY.has(k) ? money(Number(v) || 0)
    : k === 'workingType' ? (v === 'parttime' ? 'Bán thời gian' : v === 'fulltime' ? 'Toàn thời gian' : String(v)) : String(v ?? '–');
const when = (iso?: string) => iso ? `${dateVN(iso.slice(0, 10))} ${new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : '';

/** Số việc đang chờ (để hiện trên menu). */
export function usePendingCount() {
  const { me, api } = useSession();
  const drivers = useDrivers();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!me) return;
    let alive = true;
    const load = () => api<{ pending: Req[] }>('/api/v2/driver-requests').then(r => alive && setN(r.pending.length)).catch(() => undefined);
    load();
    const t = setInterval(load, 30000);
    addEventListener('vietgo:requests-changed', load);
    return () => { alive = false; clearInterval(t); removeEventListener('vietgo:requests-changed', load); };
  }, [me?.uid]);
  const pendingDrivers = me?.role === 'admin' ? drivers.rows.filter(d => d.approvalStatus === 'pending').length : 0;
  return n + pendingDrivers;
}

export default function Approvals() {
  const { me, api } = useSession();
  const isAdmin = me!.role === 'admin';
  const drivers = useDrivers();
  const [data, setData] = useState<{ pending: Req[]; recent: Req[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => api<{ pending: Req[]; recent: Req[] }>('/api/v2/driver-requests').then(setData).catch(e => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const byId = useMemo(() => new Map(drivers.rows.map(d => [d.id, d])), [drivers.rows]);
  const pendingDrivers = isAdmin ? drivers.rows.filter(d => d.approvalStatus === 'pending') : [];

  async function act(key: string, body: Record<string, unknown>, decision: 'approved' | 'rejected') {
    let note = '';
    if (decision === 'rejected') {
      const r = prompt('Lý do từ chối (có thể bỏ trống):', '');
      if (r === null) return;
      note = r.trim();
    }
    setBusy(key); setErr(null);
    try {
      await api('/api/v2/driver-requests', { ...body, decision, note });
      dispatchEvent(new Event('vietgo:requests-changed'));
      await load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  }

  const changeRows = (r: Req) => {
    const cur = r.type === 'driver_update' ? byId.get(String(r.driver?.id)) : undefined;
    const src = r.changes && Object.keys(r.changes).length ? r.changes : r.driver;
    return Object.entries(src || {}).filter(([k]) => !HIDDEN.has(k) && k in LABELS && (r.type === 'driver_create' ? src[k] !== '' && src[k] != null : true))
      .filter(([k, v]) => r.type === 'driver_create' || !cur || JSON.stringify((cur as any)[k] ?? null) !== JSON.stringify(v ?? null))
      .map(([k, v]) => ({ k, label: LABELS[k], before: cur ? show(k, (cur as any)[k]) : null, after: show(k, v) }));
  };

  const pending = data?.pending || [];
  return (
    <>
      <PageHeader title="Chờ duyệt" sub={isAdmin ? 'Hồ sơ Quản lý gửi lên. Chỉ áp dụng vào dữ liệu thật khi bạn bấm Duyệt.' : 'Các yêu cầu bạn đã gửi và kết quả duyệt.'} />
      <ErrorBox error={err} />
      {!data ? <Empty>Đang tải…</Empty> : (
        <div className="space-y-3">
          {pending.length === 0 && pendingDrivers.length === 0 && <Card><Empty>Không có hồ sơ nào đang chờ duyệt.</Empty></Card>}
          {pending.map(r => (
            <Card key={r.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <div className="font-medium text-slate-900">{r.type === 'driver_create' ? 'Thêm tài xế mới' : 'Sửa hồ sơ'}: {r.driver?.name} {r.driver?.code && <span className="text-slate-500 num">({r.driver.code})</span>}</div>
                  <div className="text-xs text-slate-500">Gửi bởi {r.submittedBy?.displayName || '–'} lúc {when(r.createdAt)}</div>
                </div>
                {isAdmin ? (
                  <div className="flex gap-2">
                    <Btn variant="outline" className="!text-rose-600" disabled={busy === r.id} onClick={() => act(r.id, { action: 'review', id: r.id }, 'rejected')}><X size={14} />Từ chối</Btn>
                    <Btn disabled={busy === r.id} onClick={() => act(r.id, { action: 'review', id: r.id }, 'approved')}><Check size={14} />{busy === r.id ? 'Đang xử lý…' : 'Duyệt'}</Btn>
                  </div>
                ) : <Tag tone="amber">Đang chờ Quản trị duyệt</Tag>}
              </div>
              <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
                {changeRows(r).map(c => (
                  <tr key={c.k}><td className="py-1.5 pr-3 text-slate-500 w-36">{c.label}</td>
                    <td className="py-1.5">{c.before !== null && <span className="text-slate-400 line-through mr-2">{c.before}</span>}<span className="font-medium">{c.after}</span></td></tr>
                ))}
              </tbody></table>
            </Card>
          ))}
          {pendingDrivers.map(d => (
            <Card key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium text-slate-900">Hồ sơ chờ duyệt: {d.name} <span className="text-slate-500 num">({d.code})</span></div>
                <div className="text-xs text-slate-500 num">{d.phone} · {d.licensePlate || 'chưa có biển số'}</div>
              </div>
              <div className="flex gap-2">
                <Btn variant="outline" className="!text-rose-600" disabled={busy === d.id} onClick={() => act(d.id, { action: 'reviewDriver', driverId: d.id }, 'rejected')}><X size={14} />Từ chối</Btn>
                <Btn disabled={busy === d.id} onClick={() => act(d.id, { action: 'reviewDriver', driverId: d.id }, 'approved')}><Check size={14} />Duyệt</Btn>
              </div>
            </Card>
          ))}
          {(data.recent || []).length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 font-medium">Đã xử lý gần đây</div>
              <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
                {data.recent.map(r => (
                  <tr key={r.id}>
                    <td className="px-4 py-2">{r.type === 'driver_create' ? 'Thêm' : 'Sửa'} {r.driver?.name} <span className="text-slate-500 num">{r.driver?.code}</span>
                      <div className="text-xs text-slate-500">Gửi bởi {r.submittedBy?.displayName || '–'} · {when(r.createdAt)}</div></td>
                    <td className="px-3">{r.status === 'approved' ? <Tag tone="emerald">Đã duyệt</Tag> : <Tag tone="rose">Từ chối</Tag>}</td>
                    <td className="px-3 text-xs text-slate-500 hidden sm:table-cell">{r.reviewedBy?.displayName} {when(r.reviewedAt)}{r.reviewNote ? ` · ${r.reviewNote}` : ''}</td>
                  </tr>
                ))}
              </tbody></table>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
