import { useEffect, useMemo, useState } from 'react';
import { Phone, AlertTriangle } from 'lucide-react';
import { useAttendance } from '../lib/data';
import { Card, Tag } from './ui';
import { AREAS, DAY_PARTS, attendanceCode, dayPartState, digits, type Attendance, type Driver } from '../../shared/model';

type Mode = 'sang' | 'ngay';
type Slot = { from: number; to: number; partKey: typeof DAY_PARTS[number]['key'] };

const pad = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const short = (m: number) => (m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m / 60}h`);

function makeSlots(mode: Mode): Slot[] {
  const [from, to, step] = mode === 'sang' ? [6 * 60, 12 * 60, 30] : [6 * 60, 24 * 60, 60];
  const out: Slot[] = [];
  for (let m = from; m < to; m += step) {
    const part = DAY_PARTS.find(p => m >= p.from && m < p.to) || DAY_PARTS[0];
    out.push({ from: m, to: m + step, partKey: part.key });
  }
  return out;
}

const THRESHOLD_KEY = 'vg_online_threshold';

/**
 * Biểu đồ số tài xế online theo khung giờ (buổi sáng chia 30 phút, hoặc cả ngày theo giờ) để thấy khung nào thiếu người.
 * Dùng chung dữ liệu điểm danh đang mở (không đọc thêm Firestore); chọn ngày khác mới đọc ngày đó.
 */
export default function OnlineChart({ drivers, today, nowMin }: { drivers: Driver[]; today: string; nowMin: number }) {
  const [mode, setMode] = useState<Mode>('sang');
  const [area, setArea] = useState<string>('');
  const [date, setDate] = useState(today);
  const [threshold, setThreshold] = useState<number>(() => Number(localStorage.getItem(THRESHOLD_KEY)) || 3);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { localStorage.setItem(THRESHOLD_KEY, String(threshold)); }, [threshold]);
  useEffect(() => setDate(today), [today]);

  const att = useAttendance(date);
  const byDriver = useMemo(() => new Map(att.rows.map(a => [a.driverId, a] as [string, Attendance])), [att.rows]);
  const scoped = useMemo(() => drivers.filter(d => !area || (d.area || '') === area), [drivers, area]);
  const noArea = drivers.filter(d => !d.area).length;
  const slots = useMemo(() => makeSlots(mode), [mode]);

  const data = useMemo(() => slots.map(s => {
    const online: { d: Driver; a?: Attendance }[] = [], leave: Driver[] = [], idle: Driver[] = [];
    for (const d of scoped) {
      const a = byDriver.get(d.id);
      const st = dayPartState(a, { key: s.partKey, label: '', from: s.from, to: s.to } as any);
      if (st === 'online') online.push({ d, a });
      else if (st === 'leave') leave.push(d);
      else if (!d.attendanceExempt) idle.push(d);
    }
    return { ...s, online, leave, idle };
  }), [slots, scoped, byDriver]);

  const max = Math.max(threshold, ...data.map(x => x.online.length), 1);
  const isToday = date === today;
  const lowSlots = data.filter(x => x.online.length < threshold);
  const sel = picked != null ? data[picked] : null;
  const phoneLink = (d: Driver) => d.phone ? <a href={`tel:${digits(d.phone)}`} className="inline-flex items-center gap-1 text-sky-700 hover:underline num whitespace-nowrap"><Phone size={12} />{d.phone}</a> : null;

  return (
    <Card className="mb-6 min-w-0">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="font-medium text-slate-900 mr-auto">Tài xế online theo khung giờ</h2>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs">
          {([['sang', 'Sáng 6h–12h (30 phút)'], ['ngay', 'Cả ngày (theo giờ)']] as [Mode, string][]).map(([m, l]) => (
            <button key={m} onClick={() => { setMode(m); setPicked(null); }} className={`px-2.5 py-1.5 ${mode === m ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'}`}>{l}</button>
          ))}
        </div>
        <select value={area} onChange={e => { setArea(e.target.value); setPicked(null); }} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
          <option value="">Tất cả khu vực</option>{AREAS.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <input type="date" value={date} onChange={e => { setDate(e.target.value || today); setPicked(null); }} className="rounded-lg border border-slate-200 px-2 py-1 text-xs num" />
        <label className="flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap">Ngưỡng tối thiểu
          <input type="number" min={0} max={99} value={threshold} onChange={e => setThreshold(Math.max(0, Math.min(99, Number(e.target.value) || 0)))} className="w-14 rounded-lg border border-slate-200 px-2 py-1 num" />
        </label>
      </div>

      <div className="px-4 pt-3 text-xs">
        {lowSlots.length > 0
          ? <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle size={13} />{lowSlots.length} khung dưới {threshold} tài xế: {lowSlots.map(x => short(x.from)).join(', ')}. Bấm vào cột để xem ai đang online / chưa online.</span>
          : <span className="text-slate-500">Mọi khung đều đủ từ {threshold} tài xế. Bấm vào cột để xem chi tiết.</span>}
        {area && noArea > 0 && <div className="text-slate-400 mt-1">{noArea} tài xế chưa chọn khu vực (không tính khi lọc). Chọn trong hồ sơ tài xế.</div>}
      </div>

      <div className="overflow-x-auto px-2 pb-2">
        <div className="flex items-end gap-1 pt-6 px-2" style={{ minWidth: data.length * 34, height: 190 }}>
          {data.map((x, i) => {
            const n = x.online.length;
            const low = n < threshold;
            const now = isToday && nowMin >= x.from && nowMin < x.to;
            const h = Math.round((n / max) * 130);
            return (
              <button key={x.from} onClick={() => setPicked(picked === i ? null : i)} title={`${pad(x.from)}–${pad(x.to)}: ${n} tài xế online`}
                className={`flex-1 min-w-[28px] flex flex-col items-center justify-end h-full rounded-md ${picked === i ? 'bg-slate-100' : ''} ${now ? 'ring-2 ring-sky-400' : ''}`}>
                <span className={`text-xs num mb-0.5 ${low ? 'text-amber-700 font-semibold' : 'text-slate-700'}`}>{n}</span>
                <span className={`w-full max-w-[30px] rounded-t ${low ? (n === 0 ? 'bg-rose-400' : 'bg-amber-400') : 'bg-slate-400'}`} style={{ height: Math.max(h, 2) }} />
                <span className={`mt-1 text-[10px] num whitespace-nowrap ${now ? 'text-sky-700 font-semibold' : 'text-slate-500'}`}>{short(x.from)}</span>
              </button>
            );
          })}
        </div>
        <div className="px-2 text-[11px] text-slate-400">Số tài xế online trong khung (theo khung giờ đăng ký, hoặc giờ vào–ra ca). Không tính người báo nghỉ khung đó.{att.error && <span className="text-rose-600"> {att.error}</span>}</div>
      </div>

      {sel && (
        <div className="border-t border-slate-200 p-3 grid sm:grid-cols-2 gap-3 text-sm">
          <section>
            <div className="text-xs font-medium text-emerald-700 mb-1">Online {pad(sel.from)}–{pad(sel.to)} ({sel.online.length})</div>
            {sel.online.length === 0 ? <div className="text-xs text-slate-400">Không ai.</div> : (
              <ul className="space-y-1">{sel.online.map(({ d, a }) => (
                <li key={d.id} className="flex items-center justify-between gap-2"><span className="min-w-0">{d.name} <span className="text-slate-400 num">{attendanceCode(d)}</span>{a?.timeRange && <span className="block text-xs text-slate-500">{a.timeRange}</span>}</span>{phoneLink(d)}</li>
              ))}</ul>
            )}
          </section>
          <section>
            <div className="text-xs font-medium text-rose-700 mb-1">Chưa online khung này ({sel.idle.length}){sel.leave.length > 0 && <span className="ml-2"><Tag tone="sky">{sel.leave.length} báo nghỉ</Tag></span>}</div>
            {sel.idle.length === 0 ? <div className="text-xs text-slate-400">Không ai.</div> : (
              <ul className="space-y-1">{sel.idle.map(d => (
                <li key={d.id} className="flex items-center justify-between gap-2 rounded-md bg-rose-50 px-2 py-0.5"><span className="min-w-0">{d.name} <span className="text-slate-400 num">{attendanceCode(d)}</span></span>{phoneLink(d)}</li>
              ))}</ul>
            )}
          </section>
        </div>
      )}
    </Card>
  );
}
