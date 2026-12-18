import { useMemo, useState } from 'react';
import { Search, Download, AlertTriangle, Flag, Bot } from 'lucide-react';
import { useAttendanceRange, useDrivers, setTimingFlag } from '../lib/data';
import { useSession } from '../lib/session';
import { useVnNow } from '../lib/useToday';
import { Card, PageHeader, Btn, Input, Select, Tag, Empty, Stat, Modal, Field, ErrorBox, dateVN } from '../components/ui';
import {
  AREAS, addDays, attendanceCode, dayTiming, isActiveDriver, minLabel, parseWorkWindow, timingSummary,
  TIMING_FLAG_LABEL, TIMING_LATE_MIN, TIMING_EARLY_MIN, TIMING_STREAK,
  type Attendance, type DayTiming, type Driver, type TimingFlagType, type TimingKind,
} from '../../shared/model';

const RANGES = [7, 14, 30] as const;

const CELL: Record<TimingKind, { cls: string; label: string }> = {
  ok: { cls: 'bg-emerald-500', label: 'Đúng giờ' },
  wrong: { cls: 'bg-rose-500', label: 'Sai giờ' },
  unknown: { cls: 'bg-emerald-200', label: 'Đi làm (chưa đủ dữ liệu giờ)' },
  leave: { cls: 'bg-sky-400', label: 'Báo nghỉ' },
  absent: { cls: 'bg-slate-400', label: 'Không điểm danh' },
  none: { cls: 'bg-slate-100 ring-1 ring-inset ring-slate-200', label: 'Không có bản ghi' },
};

type Row = { d: Driver; days: DayTiming[]; att: Map<string, Attendance>; sum: ReturnType<typeof timingSummary>; advisedAt?: string };

function kindTag(t: DayTiming) {
  if (t.kind === 'wrong') return <Tag tone="rose">{t.manual ? 'Sai giờ (QL đánh dấu)' : 'Sai giờ'}</Tag>;
  if (t.kind === 'ok') return <Tag tone="emerald">{t.manual ? 'Đúng giờ (QL xác nhận)' : 'Đúng giờ'}</Tag>;
  if (t.kind === 'leave') return <Tag tone="sky">Báo nghỉ</Tag>;
  if (t.kind === 'absent') return <Tag>Không điểm danh</Tag>;
  if (t.kind === 'unknown') return <Tag tone="amber">Chưa rõ giờ</Tag>;
  return <Tag>–</Tag>;
}

export default function TimingPage() {
  const { me } = useSession();
  const now = useVnNow();
  const today = now.date;
  const nowMin = now.hour * 60 + now.minute;
  const [range, setRange] = useState<number>(7);
  const [area, setArea] = useState('');
  const [search, setSearch] = useState('');
  const [onlyBad, setOnlyBad] = useState(false);
  const [open, setOpen] = useState<Row | null>(null);
  const [flagging, setFlagging] = useState<{ d: Driver; a: Attendance; t: DayTiming } | null>(null);

  const dates = useMemo(() => Array.from({ length: range }, (_, i) => addDays(today, i - range + 1)), [range, today]);
  const drivers = useDrivers();
  const att = useAttendanceRange(dates);

  const rows: Row[] = useMemo(() => {
    const byDriver = new Map<string, Map<string, Attendance>>();
    for (const a of att.rows) {
      if (!byDriver.has(a.driverId)) byDriver.set(a.driverId, new Map());
      byDriver.get(a.driverId)!.set(a.date, a);
    }
    const s = search.trim().toLowerCase();
    return drivers.rows
      .filter(d => isActiveDriver(d) || byDriver.has(d.id))
      .filter(d => !area || (d.area || '') === area)
      .filter(d => !s || `${d.name} ${d.phone} ${d.code}`.toLowerCase().includes(s))
      .map(d => {
        const m = byDriver.get(d.id) || new Map<string, Attendance>();
        const days = dates.map(date => dayTiming(m.get(date), date));
        const advisedAt = [...m.values()].map(a => a.timingAdviceAt || '').filter(Boolean).sort().pop();
        return { d, days, att: m, sum: timingSummary(days, today), advisedAt };
      })
      .filter(r => !onlyBad || r.sum.wrong > 0)
      .sort((x, y) => y.sum.streak - x.sum.streak || y.sum.wrong - x.sum.wrong || x.d.name.localeCompare(y.d.name, 'vi'));
  }, [drivers.rows, att.rows, dates, area, search, onlyBad, today]);

  const team = useMemo(() => {
    const judged = rows.reduce((n, r) => n + r.days.filter(d => d.kind === 'ok' || d.kind === 'wrong').length, 0);
    const wrong = rows.reduce((n, r) => n + r.sum.wrong, 0);
    return {
      streakers: rows.filter(r => r.sum.streak >= TIMING_STREAK).length,
      wrong,
      rate: judged ? Math.round((100 * (judged - wrong)) / judged) : null,
      leave: rows.reduce((n, r) => n + r.sum.leave, 0),
    };
  }, [rows]);

  // Hôm nay: ai đã đăng ký khung giờ
  const todayRows = useMemo(() => rows
    .map(r => ({ r, a: r.att.get(today), t: r.days[r.days.length - 1] }))
    .filter(x => x.a && x.t && x.t.kind !== 'leave' && x.t.kind !== 'absent' && x.t.kind !== 'none')
    .map(x => ({ ...x, win: parseWorkWindow(x.t.registered) }))
    .sort((x, y) => (x.win?.startMin ?? 9999) - (y.win?.startMin ?? 9999)), [rows, today]);

  function exportCsv() {
    const head = ['Mã', 'Tài xế', 'SĐT', 'Khu vực', 'Đi làm', 'Nghỉ', 'Không điểm danh', 'Sai giờ', 'Chuỗi sai hiện tại', 'Đúng giờ (%)', 'Muộn TB (phút)', ...dates.map(dateVN)];
    const code = (t: DayTiming) => t.kind === 'wrong' ? `SAI: ${t.reason || ''}` : CELL[t.kind].label;
    const lines = rows.map(r => [r.d.code, r.d.name, r.d.phone, r.d.area || '', r.sum.worked, r.sum.leave, r.sum.absent, r.sum.wrong, r.sum.streak, r.sum.onTimeRate ?? '', r.sum.avgLate || '', ...r.days.map(code)]);
    const csv = '\ufeff' + [head, ...lines].map(x => x.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `gio-giac-${dates[0]}_${today}.csv`; link.click();
  }

  return (
    <>
      <PageHeader title="Giờ giấc tài xế"
        sub={`So khung giờ đăng ký với giờ báo online / off thật. Lên muộn quá ${TIMING_LATE_MIN} phút hoặc off sớm quá ${TIMING_EARLY_MIN} phút là sai giờ. Sai ${TIMING_STREAK} ngày đi làm liên tiếp thì 10:00 hôm sau bot nhắc trong nhóm (tag tài xế).`}
        actions={<Btn variant="outline" onClick={exportCsv}><Download size={16} />Xuất Excel (CSV)</Btn>} />
      <ErrorBox error={att.error || drivers.error} />

      <Card className="p-3 mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-300 overflow-hidden">
          {RANGES.map(n => (
            <button key={n} onClick={() => setRange(n)} className={`px-3 py-2 text-sm ${range === n ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{n} ngày</button>
          ))}
        </div>
        <Select value={area} onChange={e => setArea(e.target.value)} className="w-40">
          <option value="">Mọi khu vực</option>
          {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
        </Select>
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Tìm tên, SĐT, mã" value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 px-1">
          <input type="checkbox" className="h-4 w-4 accent-rose-600" checked={onlyBad} onChange={e => setOnlyBad(e.target.checked)} />Chỉ người có sai giờ
        </label>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label={`Sai ${TIMING_STREAK}+ ngày liền`} value={team.streakers} tone={team.streakers ? 'rose' : 'slate'} sub="Bot sẽ / đã nhắc trong nhóm" />
        <Stat label={`Lượt sai giờ (${range} ngày)`} value={team.wrong} tone={team.wrong ? 'amber' : 'slate'} />
        <Stat label="Tỷ lệ đúng giờ cả đội" value={team.rate == null ? '–' : `${team.rate}%`} tone="emerald" />
        <Stat label={`Ngày báo nghỉ (${range} ngày)`} value={team.leave} tone="sky" />
      </div>

      <Card className="mb-4 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold text-slate-900">Hôm nay {dateVN(today)}</h2>
            <p className="text-xs text-slate-500">Tới giờ mà chưa thấy tài xế lên app thì bấm “Đánh dấu” để ghi sai giờ (bot dùng để đếm ngày sai liên tiếp).</p></div>
        </div>
        {!att.ready ? <Empty>Đang tải…</Empty> : todayRows.length === 0 ? <Empty>Hôm nay chưa có ai đăng ký khung giờ.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 text-left">
                <tr><th className="px-4 py-2.5 font-medium">Tài xế</th><th className="px-3 font-medium">Đăng ký</th><th className="px-3 font-medium">Báo online</th><th className="px-3 font-medium">Off</th><th className="px-3 font-medium">Tình trạng</th><th className="px-3"></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {todayRows.map(({ r, a, t, win }) => {
                  const notYet = win && nowMin < win.startMin;
                  return (
                    <tr key={r.d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5"><div className="font-medium text-slate-900">{r.d.name}</div><div className="text-xs text-slate-500 num">đuôi {attendanceCode(r.d)}{r.d.area ? ` · ${r.d.area}` : ''}</div></td>
                      <td className="px-3 whitespace-nowrap">{t.registered || '–'}{a!.preRegistered && <div className="text-[11px] text-slate-400">báo từ tối qua</div>}</td>
                      <td className="px-3 num whitespace-nowrap">{t.seenMin != null ? minLabel(t.seenMin) : <span className="text-slate-400">chưa thấy</span>}</td>
                      <td className="px-3 num whitespace-nowrap">{t.outMin != null ? minLabel(t.outMin) : '–'}</td>
                      <td className="px-3"><div className="flex flex-wrap items-center gap-1">{notYet && t.kind !== 'wrong' ? <Tag>Chưa tới giờ</Tag> : kindTag(t)}</div>{t.reason && <div className="text-xs text-slate-500 mt-0.5">{t.reason}</div>}</td>
                      <td className="px-3 text-right"><Btn variant="ghost" onClick={() => setFlagging({ d: r.d, a: a!, t })}><Flag size={14} />Đánh dấu</Btn></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Tổng hợp {range} ngày ({dateVN(dates[0])} – {dateVN(today)})</h2>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
            {(['ok', 'wrong', 'unknown', 'leave', 'absent', 'none'] as TimingKind[]).map(k => (
              <span key={k} className="inline-flex items-center gap-1"><span className={`h-3 w-3 rounded-sm ${CELL[k].cls}`} />{CELL[k].label}</span>
            ))}
          </div>
        </div>
        {!att.ready ? <Empty>Đang tải…</Empty> : rows.length === 0 ? <Empty>Không có tài xế nào.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Tài xế</th>
                  <th className="px-3 font-medium">Từng ngày</th>
                  <th className="px-2 font-medium text-right">Đi làm</th>
                  <th className="px-2 font-medium text-right">Nghỉ</th>
                  <th className="px-2 font-medium text-right" title="Không điểm danh / không báo nghỉ">Vắng</th>
                  <th className="px-2 font-medium text-right">Sai giờ</th>
                  <th className="px-2 font-medium text-right">Chuỗi sai</th>
                  <th className="px-3 font-medium text-right">Đúng giờ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(r => (
                  <tr key={r.d.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setOpen(r)}>
                    <td className="px-4 py-2.5 min-w-40">
                      <div className="font-medium text-slate-900 flex items-center gap-1">{r.d.name}{r.sum.streak >= TIMING_STREAK && <AlertTriangle size={14} className="text-rose-600" />}</div>
                      <div className="text-xs text-slate-500 num">đuôi {attendanceCode(r.d)}{r.d.area ? ` · ${r.d.area}` : ''}{r.advisedAt ? ` · bot nhắc ${dateVN(r.advisedAt).slice(0, 5)}` : ''}</div>
                    </td>
                    <td className="px-3">
                      <div className="flex gap-0.5">
                        {r.days.map(t => <span key={t.date} title={`${dateVN(t.date)}: ${t.kind === 'wrong' ? 'Sai giờ – ' + (t.reason || '') : CELL[t.kind].label}${t.registered ? ` (đăng ký ${t.registered})` : ''}`} className={`h-4 ${range > 14 ? 'w-2' : 'w-3.5'} rounded-sm ${CELL[t.kind].cls}`} />)}
                      </div>
                    </td>
                    <td className="px-2 text-right num">{r.sum.worked}</td>
                    <td className="px-2 text-right num">{r.sum.leave || ''}</td>
                    <td className="px-2 text-right num">{r.sum.absent || ''}</td>
                    <td className="px-2 text-right num">{r.sum.wrong ? <span className="text-rose-600 font-medium">{r.sum.wrong}</span> : ''}</td>
                    <td className="px-2 text-right">{r.sum.streak ? <Tag tone={r.sum.streak >= TIMING_STREAK ? 'rose' : 'amber'}>{r.sum.streak} ngày</Tag> : ''}</td>
                    <td className="px-3 text-right num">{r.sum.onTimeRate == null ? '–' : `${r.sum.onTimeRate}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open && <DriverTiming row={rows.find(r => r.d.id === open.d.id) || open} onClose={() => setOpen(null)} onFlag={(a, t) => setFlagging({ d: open.d, a, t })} />}
      {flagging && <FlagModal {...flagging} nowLabel={minLabel(nowMin)} isToday={flagging.a.date === today}
        onClose={() => setFlagging(null)}
        onSave={async (type, note) => { await setTimingFlag(me!, flagging.a, type, note); setFlagging(null); }} />}
    </>
  );
}

function DriverTiming({ row, onClose, onFlag }: { row: Row; onClose(): void; onFlag(a: Attendance, t: DayTiming): void }) {
  const { d, days, sum, att } = row;
  return (
    <Modal wide title={`${d.name} · giờ giấc ${days.length} ngày`} onClose={onClose}>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-4 text-center">
        {[['Đi làm', sum.worked], ['Nghỉ', sum.leave], ['Vắng', sum.absent], ['Sai giờ', sum.wrong], ['Chuỗi sai', sum.streak], ['Đúng giờ', sum.onTimeRate == null ? '–' : sum.onTimeRate + '%']].map(([l, v]) => (
          <div key={String(l)} className="rounded-lg bg-slate-50 py-2"><div className="text-[11px] text-slate-500">{l}</div><div className="font-semibold num">{v}</div></div>
        ))}
      </div>
      {sum.avgLate > 0 && <p className="text-sm text-slate-600 mb-2">Những ngày lên muộn, trung bình muộn <b className="num">{sum.avgLate} phút</b> so với giờ đăng ký.</p>}
      {row.advisedAt && <p className="text-sm text-slate-600 mb-2 flex items-center gap-1"><Bot size={14} />Bot đã nhắc trong nhóm ngày {dateVN(row.advisedAt)}.</p>}
      <ul className="divide-y divide-slate-100">
        {[...days].reverse().map(t => {
          const a = att.get(t.date);
          return (
            <li key={t.date} className="py-2.5 flex flex-wrap items-start gap-x-3 gap-y-1">
              <div className="w-16 font-medium num text-slate-700">{dateVN(t.date).slice(0, 5)}</div>
              <div className="flex-1 min-w-48">
                <div className="flex flex-wrap items-center gap-1">{kindTag(t)}{t.registered && <span className="text-xs text-slate-500">đăng ký {t.registered}</span>}</div>
                <div className="text-xs text-slate-500 mt-0.5 num">
                  {t.seenMin != null && <>báo online {minLabel(t.seenMin)} </>}
                  {t.outMin != null && <>· off {minLabel(t.outMin)} </>}
                  {a?.preRegistered && t.seenMin == null && <>· báo từ tối hôm trước </>}
                </div>
                {t.reason && <div className="text-xs text-rose-600 mt-0.5">{t.reason}</div>}
                {t.manual && <div className="text-[11px] text-slate-400">Đánh dấu bởi {t.manual.by}</div>}
              </div>
              {a && t.kind !== 'leave' && <Btn variant="ghost" onClick={() => onFlag(a, t)}><Flag size={14} />Đánh dấu</Btn>}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

function FlagModal({ d, a, t, isToday, nowLabel, onClose, onSave }: { d: Driver; a: Attendance; t: DayTiming; isToday: boolean; nowLabel: string; onClose(): void; onSave(type: TimingFlagType | '', note: string): Promise<void> }) {
  const [type, setType] = useState<TimingFlagType | ''>(a.timingFlag?.type || 'late_start');
  const [note, setNote] = useState(a.timingFlag?.note || (isToday && !a.timingFlag ? `${nowLabel} chưa thấy lên app` : ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const opts: [TimingFlagType | '', string][] = [
    ['late_start', `${TIMING_FLAG_LABEL.late_start} (VD: báo 6h, 8h chưa thấy)`],
    ['early_off', TIMING_FLAG_LABEL.early_off],
    ['no_show', TIMING_FLAG_LABEL.no_show],
    ['ok', TIMING_FLAG_LABEL.ok],
    ['', 'Bỏ đánh dấu (để hệ thống tự tính)'],
  ];
  async function save() {
    setBusy(true); setErr(null);
    try { await onSave(type, type ? note : ''); } catch (e: any) { setErr(e?.message || String(e)); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Đánh dấu giờ giấc · ${d.name} · ${dateVN(a.date)}`} onClose={onClose}
      footer={<><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save} disabled={busy}>Lưu</Btn></>}>
      <ErrorBox error={err} />
      <div className="text-sm text-slate-600 mb-3">
        Đăng ký: <b>{t.registered || '–'}</b>{t.seenMin != null && <> · báo online {minLabel(t.seenMin)}</>}{t.outMin != null && <> · off {minLabel(t.outMin)}</>}
        {t.reason && !t.manual && <div className="text-rose-600 text-xs mt-1">Hệ thống tự tính: {t.reason}</div>}
      </div>
      <div className="space-y-1.5 mb-3">
        {opts.map(([k, label]) => (
          <label key={k || 'none'} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${type === k ? 'border-slate-900 bg-slate-50' : 'border-slate-200'}`}>
            <input type="radio" name="tf" checked={type === k} onChange={() => setType(k)} className="accent-slate-900" />{label}
          </label>
        ))}
      </div>
      {type && <Field label="Ghi chú (không bắt buộc)"><Input value={note} onChange={e => setNote(e.target.value)} placeholder="VD: 8h05 chưa thấy lên app" /></Field>}
    </Modal>
  );
}
