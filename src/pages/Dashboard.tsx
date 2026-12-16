import { useMemo } from 'react';
import { Lock, Unlock, MessageCircle, Phone } from 'lucide-react';
import { useAttendance, useDrivers, useEvents, setAttendance } from '../lib/data';
import { useSession } from '../lib/session';
import OnlineChart from '../components/OnlineChart';
import { useVnNow } from '../lib/useToday';
import { Card, PageHeader, Stat, Btn, Empty, timeVN, dateVN, Tag } from '../components/ui';
import { isActiveDriver, attendanceCode, addDays, digits, DAY_PARTS, dayPartState, type Attendance, type Driver, type DayPartState } from '../../shared/model';

const EVENT_TEXT: Record<string, string> = {
  check_in: 'điểm danh vào ca', check_out: 'kết thúc ca', status_update: 'đổi trạng thái', lock: 'bị khoá nhận đơn', unlock: 'được mở khoá nhận đơn',
  checkin_rejected: 'bị chặn: người khác dùng mã điểm danh', zalo_bound: 'được gắn Zalo lần đầu', zalo_unbound: 'được gỡ gắn Zalo',
};

/** Thống kê theo buổi Sáng / Chiều / Tối: ai online, ai báo nghỉ, ai chưa online chưa báo (bấm số để gọi). */
function DayParts({ active, byDriver, nowMin }: { active: Driver[]; byDriver: Map<string, Attendance>; nowMin: number }) {
  const phoneLink = (d: Driver) => d.phone ? <a href={`tel:${digits(d.phone)}`} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1.5 -my-1 text-sky-700 hover:underline num shrink-0 whitespace-nowrap"><Phone size={12} />{d.phone}</a> : null;
  return (
    <div className="grid md:grid-cols-3 gap-3 mb-6">
      {DAY_PARTS.map(part => {
        const groups: Record<DayPartState | 'exempt', { d: Driver; a?: Attendance }[]> = { online: [], leave: [], missing: [], other: [], exempt: [] };
        active.forEach(d => { const a = byDriver.get(d.id); const s = dayPartState(a, part); groups[s === 'missing' && d.attendanceExempt ? 'exempt' : s].push({ d, a }); });
        const isNow = nowMin >= part.from && nowMin < part.to;
        const pad = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        return (
          <Card key={part.key} className={`min-w-0 ${isNow ? 'ring-2 ring-sky-400' : ''}`}>
            <div className={`px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 ${isNow ? 'bg-sky-50' : ''}`}>
              <h2 className="font-medium text-slate-900">Buổi {part.label} <span className="text-xs text-slate-500 num">{pad(part.from)}–{pad(part.to)}</span>{isNow && <span className="ml-2"><Tag tone="sky">Đang diễn ra</Tag></span>}</h2>
              <span className="text-sm whitespace-nowrap"><b className="text-emerald-700 num">{groups.online.length}</b> <span className="text-slate-500">online</span></span>
            </div>
            <div className="p-3 space-y-3 text-sm">
              <section>
                <div className="text-xs font-medium text-rose-700 mb-1">Chưa online, chưa báo ({groups.missing.length})</div>
                {groups.missing.length === 0 ? <div className="text-xs text-slate-400">Không ai.</div> : (
                  <ul className="space-y-1">
                    {groups.missing.map(({ d }) => (
                      <li key={d.id} className="flex items-center justify-between gap-2 rounded-md bg-rose-50 px-2 py-1">
                        <span className="min-w-0 flex-1">{d.name} <span className="text-slate-400 num whitespace-nowrap">{attendanceCode(d)}</span></span>{phoneLink(d)}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <div className="text-xs font-medium text-emerald-700 mb-1">Đang online ({groups.online.length})</div>
                {groups.online.length === 0 ? <div className="text-xs text-slate-400">Chưa ai.</div> : (
                  <ul className="space-y-1">
                    {groups.online.map(({ d, a }) => (
                      <li key={d.id} className="flex items-center justify-between gap-2 px-2 py-0.5">
                        <span className="min-w-0 flex-1">{d.name} <span className="text-slate-400 num whitespace-nowrap">{attendanceCode(d)}</span>{a?.timeRange && <span className="block text-xs text-slate-500">{a.timeRange}</span>}</span>{phoneLink(d)}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {groups.leave.length > 0 && (
                <section>
                  <div className="text-xs font-medium text-sky-700 mb-1">Báo nghỉ ({groups.leave.length})</div>
                  <ul className="space-y-1">
                    {groups.leave.map(({ d, a }) => (
                      <li key={d.id} className="px-2"><span>{d.name}</span> <span className="text-xs text-slate-500">{a?.note || ''}</span></li>
                    ))}
                  </ul>
                </section>
              )}
              {groups.exempt.length > 0 && (
                <div className="text-xs text-slate-500">Không làm thường xuyên (không cần nhắc): {groups.exempt.map(x => x.d.name).join(', ')}</div>
              )}
              {groups.other.length > 0 && (
                <div className="text-xs text-slate-500">Đã điểm danh nhưng không làm buổi này: {groups.other.map(x => x.d.name).join(', ')}</div>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const { me } = useSession();
  const now = useVnNow();
  const today = now.date;
  const drivers = useDrivers();
  const att = useAttendance(today);
  const tomorrow = useAttendance(addDays(today, 1));
  const events = useEvents(today);

  const active = useMemo(() => drivers.rows.filter(isActiveDriver), [drivers.rows]);
  const byDriver = useMemo(() => new Map(att.rows.map(a => [a.driverId, a])), [att.rows]);
  const count = (s: Attendance['status']) => att.rows.filter(a => a.status === s && active.some(d => d.id === a.driverId)).length;
  const missing = active.filter(d => !d.attendanceExempt && (!byDriver.get(d.id) || byDriver.get(d.id)!.status === 'absent'));
  const exemptIdle = active.filter(d => d.attendanceExempt && (!byDriver.get(d.id) || byDriver.get(d.id)!.status === 'absent'));
  const locked = att.rows.filter(a => a.dispatchLocked);
  const feed = [...events.rows].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 40);
  const tomorrowCount = tomorrow.rows.filter(a => a.status === 'on_duty' || a.status === 'standby').length;
  const before9 = now.hour < 9;

  return (
    <>
      <PageHeader title={`Hôm nay, ${dateVN(today)}`} sub={before9 ? 'Khung điểm danh bắt buộc 06:00 – 09:00 đang mở.' : 'Đã qua 09:00: tài xế chưa điểm danh bị tạm khoá nhận đơn.'} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <Stat label="Tài xế đang hoạt động" value={active.length} />
        <Stat label="Đang chạy" value={count('on_duty')} tone="emerald" sub={`${count('off_duty')} đã nghỉ ca`} />
        <Stat label="Báo nghỉ" value={count('emergency_leave')} tone="sky" />
        <Stat label="Chưa điểm danh" value={missing.length} tone={missing.length ? 'rose' : 'slate'} />
        <Stat label="Đang khoá nhận đơn" value={locked.length} tone={locked.length ? 'amber' : 'slate'} sub={now.hour >= 21 ? `${tomorrowCount} đã đăng ký ngày mai` : undefined} />
      </div>

      <OnlineChart drivers={active} today={today} nowMin={now.hour * 60 + now.minute} />
      <DayParts active={active} byDriver={byDriver} nowMin={now.hour * 60 + now.minute} />

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-4">
          <Card>
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-medium text-slate-900">Đang khoá nhận đơn</h2><span className="text-xs text-slate-500">Mở khoá ở đây, bot Zalo tự cập nhật</span>
            </div>
            {locked.length === 0 ? <Empty>Không ai bị khoá.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {locked.map(a => {
                  const d = drivers.rows.find(x => x.id === a.driverId);
                  return (
                    <li key={a.id} className="px-4 py-2.5 flex items-center gap-3">
                      <Lock size={16} className="text-amber-500 shrink-0" />
                      <div className="flex-1 min-w-0"><div className="text-sm font-medium truncate">{a.driverName}</div><div className="text-xs text-slate-500 truncate">{a.lockReason || a.note || 'Điểm danh sau 09:00'}</div></div>
                      {d && <Btn variant="outline" onClick={() => setAttendance(me!, d, today, { dispatchLocked: false, lockReason: '' }, a)}><Unlock size={14} />Mở khoá</Btn>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card>
            <div className="px-4 py-3 border-b border-slate-200"><h2 className="font-medium text-slate-900">Chưa điểm danh ({missing.length})</h2></div>
            {exemptIdle.length > 0 && <div className="px-4 pt-2 text-xs text-slate-500">Không làm thường xuyên, không tính: {exemptIdle.map(d => d.name).join(', ')}</div>}
            {missing.length === 0 ? <Empty>Tất cả đã điểm danh.</Empty> : (
              <div className="p-3 flex flex-wrap gap-2">
                {missing.map(d => <span key={d.id} className="rounded-lg bg-slate-100 px-2.5 py-1 text-sm">{d.name} <span className="text-slate-400 num">{attendanceCode(d)}</span></span>)}
              </div>
            )}
          </Card>
        </div>
        <Card className="lg:col-span-2">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2"><MessageCircle size={16} className="text-sky-500" /><h2 className="font-medium text-slate-900">Hoạt động trực tiếp</h2></div>
          {feed.length === 0 ? <Empty>Chưa có hoạt động hôm nay.</Empty> : (
            <ul className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {feed.map(e => (
                <li key={e.id} className={`px-4 py-2.5 text-sm ${e.eventType === 'checkin_rejected' ? 'bg-rose-50' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span><b className="font-medium">{e.driverName}</b> {EVENT_TEXT[e.eventType] || e.eventType}</span>
                    <span className="text-xs text-slate-400 num shrink-0">{timeVN(e.occurredAt)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <Tag tone={e.eventType === 'checkin_rejected' ? 'rose' : e.eventType === 'zalo_bound' ? 'amber' : e.recordedBy === 'bot' ? 'sky' : 'slate'}>{e.eventType === 'checkin_rejected' ? 'Chặn' : e.eventType === 'zalo_bound' ? 'Gắn Zalo' : e.recordedBy === 'bot' ? 'Zalo' : e.actor || 'Web'}</Tag>
                    {e.note && <span className={`text-xs text-slate-500 ${e.eventType === 'checkin_rejected' || e.eventType === 'zalo_bound' ? '' : 'truncate'}`}>{e.note}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <div className="mt-4 text-xs text-slate-400">Cập nhật tức thì từ Zalo. {byDriver.size} bản ghi hôm nay.{att.error && <span className="text-rose-600"> Lỗi: {att.error}</span>}</div>
    </>
  );
}
