import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Unlock, Download, Search } from 'lucide-react';
import { useAttendance, useDrivers, setAttendance } from '../lib/data';
import { useSession } from '../lib/session';
import { useVnNow } from '../lib/useToday';
import { Card, PageHeader, StatusPill, Btn, Input, Select, Tag, Empty, timeVN, dateVN, Modal, Field } from '../components/ui';
import { isActiveDriver, attendanceCode, addDays, STATUS_LABEL, type Attendance, type DayStatus, type Driver } from '../../shared/model';

type Filter = 'all' | DayStatus | 'none' | 'locked';

export default function AttendancePage() {
  const { me } = useSession();
  const now = useVnNow();
  const [date, setDate] = useState(now.date);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ d: Driver; a?: Attendance } | null>(null);
  const drivers = useDrivers();
  const att = useAttendance(date);

  const rows = useMemo(() => {
    const map = new Map(att.rows.map(a => [a.driverId, a]));
    const list = drivers.rows.filter(d => isActiveDriver(d) || map.has(d.id)).map(d => ({ d, a: map.get(d.id) }));
    const s = search.trim().toLowerCase();
    return list
      .filter(({ d, a }) => {
        if (s && !(`${d.name} ${d.phone} ${d.code} ${d.licensePlate}`.toLowerCase().includes(s))) return false;
        if (filter === 'all') return true;
        if (filter === 'none') return !a;
        if (filter === 'locked') return !!a?.dispatchLocked;
        return a?.status === filter;
      })
      .sort((x, y) => (x.a?.checkInTime || 'z').localeCompare(y.a?.checkInTime || 'z') || x.d.name.localeCompare(y.d.name, 'vi'));
  }, [drivers.rows, att.rows, filter, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0, none: 0, locked: 0 };
    const map = new Map(att.rows.map(a => [a.driverId, a]));
    drivers.rows.filter(d => isActiveDriver(d) || map.has(d.id)).forEach(d => {
      const a = map.get(d.id); c.all++;
      if (!a) c.none++; else { c[a.status] = (c[a.status] || 0) + 1; if (a.dispatchLocked) c.locked++; }
    });
    return c;
  }, [drivers.rows, att.rows]);

  function exportCsv() {
    const head = ['Mã', 'Tài xế', 'SĐT', 'Trạng thái', 'Giờ vào', 'Giờ ra', 'Khung giờ', 'Trễ (phút)', 'Khoá nhận đơn', 'Nguồn', 'Ghi chú'];
    const lines = rows.map(({ d, a }) => [d.code, d.name, d.phone, a ? STATUS_LABEL[a.status] : 'Chưa điểm danh', timeVN(a?.checkInTime), timeVN(a?.checkOutTime), a?.timeRange || '', a?.lateMinutes || '', a?.dispatchLocked ? 'Có' : '', a?.source || '', (a?.note || '').replace(/\n/g, ' ')]);
    const csv = '﻿' + [head, ...lines].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `diem-danh-${date}.csv`; link.click();
  }

  const FILTERS: [Filter, string][] = [['all', 'Tất cả'], ['on_duty', 'Đang chạy'], ['off_duty', 'Nghỉ ca'], ['emergency_leave', 'Báo nghỉ'], ['none', 'Chưa điểm danh'], ['absent', 'Vắng'], ['locked', 'Bị khoá']];

  return (
    <>
      <PageHeader title="Điểm danh" sub="Dữ liệu từ bot Zalo cập nhật tức thì. Sửa ở đây thì bot cũng nhận được."
        actions={<Btn variant="outline" onClick={exportCsv}><Download size={16} />Xuất Excel (CSV)</Btn>} />
      <Card className="p-3 mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Btn variant="ghost" onClick={() => setDate(addDays(date, -1))} aria-label="Hôm trước"><ChevronLeft size={16} /></Btn>
          <Input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} className="w-40" />
          <Btn variant="ghost" onClick={() => setDate(addDays(date, 1))} aria-label="Hôm sau"><ChevronRight size={16} /></Btn>
          {date !== now.date && <Btn variant="ghost" onClick={() => setDate(now.date)}>Hôm nay</Btn>}
        </div>
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Tìm tên, SĐT, mã, biển số" value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
      </Card>
      <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1">
        {FILTERS.map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${filter === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
            {label} <span className="num opacity-70">{counts[k] || 0}</span>
          </button>
        ))}
      </div>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <Empty>Không có tài xế nào.</Empty> : (<>
          {/* Điện thoại: mỗi tài xế một thẻ, bấm để sửa */}
          <ul className="sm:hidden divide-y divide-slate-100">
            {rows.map(({ d, a }) => (
              <li key={d.id}>
                <button onClick={() => setEditing({ d, a })} className="w-full text-left px-4 py-3 active:bg-slate-50">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><div className="font-medium text-slate-900">{d.name}</div><div className="text-xs text-slate-500 num">{d.code} · đuôi {attendanceCode(d)}</div></div>
                    <div className="flex flex-wrap justify-end items-center gap-1 shrink-0 max-w-[55%]"><StatusPill status={a?.status} />{a?.late && <Tag tone="amber">Trễ {a.lateMinutes ? a.lateMinutes + 'p' : ''}</Tag>}{a?.dispatchLocked && <Tag tone="rose"><Lock size={10} />Khoá</Tag>}</div>
                  </div>
                  {(a?.checkInTime || a?.timeRange || a?.note) && (
                    <div className="mt-1 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                      {a?.checkInTime && <span className="num">Vào {timeVN(a.checkInTime)}{a.checkOutTime ? ` – ra ${timeVN(a.checkOutTime)}` : ''}</span>}
                      {a?.timeRange && <span>Khung {a.timeRange}</span>}
                      {a?.note && <span className="text-slate-500 w-full">{a.note}</span>}
                    </div>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 text-left">
                <tr><th className="px-4 py-2.5 font-medium">Tài xế</th><th className="px-3 font-medium">Trạng thái</th><th className="px-3 font-medium">Vào – Ra</th><th className="px-3 font-medium">Khung giờ</th><th className="px-3 font-medium hidden md:table-cell">Ghi chú</th><th className="px-3"></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(({ d, a }) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5"><div className="font-medium text-slate-900">{d.name}</div><div className="text-xs text-slate-500 num">{d.code} · đuôi {attendanceCode(d)}</div></td>
                    <td className="px-3"><div className="flex flex-wrap items-center gap-1"><StatusPill status={a?.status} />{a?.late && <Tag tone="amber">Trễ {a.lateMinutes ? a.lateMinutes + 'p' : ''}</Tag>}{a?.dispatchLocked && <Tag tone="rose"><Lock size={10} />Khoá</Tag>}</div></td>
                    <td className="px-3 num whitespace-nowrap">{timeVN(a?.checkInTime)} – {timeVN(a?.checkOutTime)}</td>
                    <td className="px-3 whitespace-nowrap">{a?.timeRange || '–'}</td>
                    <td className="px-3 hidden md:table-cell text-slate-500 max-w-64 truncate" title={a?.rawMessage || ''}>{a?.note || (a?.source === 'zalo' ? 'Qua Zalo' : '')}</td>
                    <td className="px-3 text-right"><Btn variant="ghost" onClick={() => setEditing({ d, a })}>Sửa</Btn></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}
      </Card>
      {editing && <EditAttendance date={date} {...editing} onClose={() => setEditing(null)} onSave={async patch => { await setAttendance(me!, editing.d, date, patch, editing.a); setEditing(null); }} />}
    </>
  );
}

function EditAttendance({ d, a, date, onClose, onSave }: { d: Driver; a?: Attendance; date: string; onClose(): void; onSave(p: Partial<Attendance>): Promise<void> }) {
  const [status, setStatus] = useState<DayStatus>(a?.status || 'on_duty');
  const [locked, setLocked] = useState(!!a?.dispatchLocked);
  const [timeRange, setRange] = useState(a?.timeRange || '');
  const [note, setNote] = useState(a?.note || '');
  const [lockReason, setReason] = useState(a?.lockReason || '');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const patch: Partial<Attendance> = { status, timeRange, note };
    if (locked !== !!a?.dispatchLocked) { patch.dispatchLocked = locked; patch.lockReason = locked ? lockReason || 'Quản lý khoá' : ''; }
    try { await onSave(patch); } finally { setBusy(false); }
  }
  return (
    <Modal title={`${d.name} · ${dateVN(date)}`} onClose={onClose}
      footer={<><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save} disabled={busy}>Lưu</Btn></>}>
      <div className="space-y-3">
        <Field label="Trạng thái">
          <Select value={status} onChange={e => setStatus(e.target.value as DayStatus)}>
            {(Object.keys(STATUS_LABEL) as DayStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
        </Field>
        <Field label="Khung giờ làm" hint="VD: 8h-14h"><Input value={timeRange} onChange={e => setRange(e.target.value)} /></Field>
        <Field label="Ghi chú / lý do nghỉ"><Input value={note} onChange={e => setNote(e.target.value)} /></Field>
        <div className={`rounded-lg border p-3 ${locked ? 'border-rose-200 bg-rose-50' : 'border-slate-200'}`}>
          <label className="flex items-center justify-between gap-2 text-sm font-medium">
            <span className="flex items-center gap-2">{locked ? <Lock size={16} className="text-rose-600" /> : <Unlock size={16} className="text-slate-400" />}Khoá nhận đơn hôm này</span>
            <input type="checkbox" className="h-5 w-5 accent-rose-600" checked={locked} onChange={e => setLocked(e.target.checked)} />
          </label>
          {locked && <Input className="mt-2" placeholder="Lý do khoá" value={lockReason} onChange={e => setReason(e.target.value)} />}
        </div>
        {a?.rawMessage && <div className="text-xs text-slate-500 bg-slate-50 rounded p-2">Tin Zalo gốc: “{a.rawMessage}”</div>}
      </div>
    </Modal>
  );
}
