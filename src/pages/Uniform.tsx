import { useMemo, useState } from 'react';
import { Plus, Download, Package, AlertTriangle } from 'lucide-react';
import { useDrivers, useExpenses } from '../lib/data';
import { useMovesRange, usePaymentsRange } from '../lib/uniform';
import { Card, PageHeader, Stat, Empty, money, Tag, Btn, Input, Select, Modal, ErrorBox, dateVN } from '../components/ui';
import {
  useUniformBase, IssueModal, StockModal, ItemsModal, PaymentModal, PaymentDetail, MoveDetail, DriverUniformPanel, ProofButton,
  downloadCsv, holdingText, driverLabel,
} from '../components/UniformParts';
import { isActiveDriver, vnNow, attendanceCode, type Driver } from '../../shared/model';
import {
  type StockMove, type UniformPayment, type PayKind, type PayMethod, MOVE_LABEL, PAY_KIND_LABEL, PAY_METHOD_LABEL,
  stockDocId, itemLabel, depositHeld, toCsv,
} from '../../shared/uniform';

type Tab = 'kho' | 'cap' | 'thu' | 'tx' | 'cu';
const TABS: [Tab, string][] = [['kho', 'Tồn kho'], ['cap', 'Cấp phát'], ['thu', 'Thu tiền & cọc'], ['tx', 'Theo tài xế'], ['cu', 'Tổng hợp cũ']];

function useRange() {
  const today = vnNow().date;
  const [y, m] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today.slice(0, 8) + String(last).padStart(2, '0'));
  const ui = (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-slate-500">Từ</span><Input type="date" value={from} onChange={e => setFrom(e.target.value)} className="!w-40" />
      <span className="text-slate-500">đến</span><Input type="date" value={to} onChange={e => setTo(e.target.value)} className="!w-40" />
    </div>
  );
  return { from, to, ui };
}

export default function Uniform() {
  const [tab, setTab] = useState<Tab>(() => (TABS.find(t => location.hash.endsWith('/' + t[0]))?.[0]) || 'kho');
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', '#dong-phuc/' + t); };
  const base = useUniformBase();
  return (
    <>
      <PageHeader title="Đồng phục & tiền cọc" sub="Kho đồ, cấp phát cho tài xế, thu cọc / hoàn cọc có ảnh chứng từ." />
      <ErrorBox error={base.error} />
      <div className="flex gap-1 mb-4 border-b border-slate-200 overflow-x-auto">
        {TABS.map(([t, l]) => (
          <button key={t} onClick={() => go(t)} className={`px-3 py-2.5 text-sm -mb-px border-b-2 whitespace-nowrap ${tab === t ? 'border-amber-500 text-slate-900 font-medium' : 'border-transparent text-slate-500'}`}>{l}</button>
        ))}
      </div>
      {tab === 'kho' && <StockTab />}
      {tab === 'cap' && <IssueTab />}
      {tab === 'thu' && <PaymentsTab />}
      {tab === 'tx' && <DriversTab />}
      {tab === 'cu' && <LegacyOverview />}
    </>
  );
}

/* ================= Tồn kho ================= */
function StockTab() {
  const { items, activeItems, stock, stockMap } = useUniformBase();
  const [dlg, setDlg] = useState<null | 'nhap_kho' | 'hong_mat' | 'items'>(null);
  const { from, to, ui } = useRange();
  const moves = useMovesRange(from, to);
  const [mv, setMv] = useState<StockMove | null>(null);
  const rows = useMemo(() => {
    const out: { key: string; item: string; size: string; qty: number; low: number }[] = [];
    const seen = new Set<string>();
    for (const it of activeItems) {
      for (const sz of it.sizes.length ? it.sizes : ['']) {
        const k = stockDocId(it.id, sz); seen.add(k);
        out.push({ key: k, item: it.name, size: sz, qty: stockMap.get(k) || 0, low: it.lowStock || 0 });
      }
    }
    for (const s of stock.rows) if (!seen.has(s.id) && (Number(s.qty) || 0) !== 0) out.push({ key: s.id, item: s.itemName, size: s.size, qty: Number(s.qty) || 0, low: 0 });
    return out;
  }, [activeItems, stock.rows, stockMap]);
  const lowRows = rows.filter(r => r.qty <= r.low);
  const total = rows.reduce((t, r) => t + Math.max(0, r.qty), 0);
  const list = [...moves.rows].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const imported = list.filter(m => m.type === 'nhap_kho' && !m.deleted).reduce((t, m) => t + (m.unitCost || 0) * m.qty, 0);
  function csv() {
    downloadCsv(`phieu-kho_${from}_${to}.csv`, toCsv(['Ngày', 'Loại phiếu', 'Đồ', 'Size', 'Số lượng', 'Giá nhập/cái', 'Nhà cung cấp', 'Tài xế', 'Nhập lại kho', 'Ghi chú', 'Người nhập', 'Đã xoá', 'Lý do xoá'],
      list.map(m => [m.date, MOVE_LABEL[m.type], m.itemName, m.size, m.qty, m.unitCost ?? '', m.supplier ?? '', m.driverName ?? '', m.type === 'thu_hoi' ? (m.restock === false ? 'Không' : 'Có') : '', m.note ?? '', m.createdBy, m.deleted ? 'Có' : '', m.deletedReason ?? ''])));
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => setDlg('nhap_kho')}><Plus size={16} />Nhập kho</Btn>
        <Btn variant="outline" onClick={() => setDlg('hong_mat')}>Xuất huỷ (hỏng / mất)</Btn>
        <Btn variant="outline" onClick={() => setDlg('items')}><Package size={16} />Danh mục đồ ({items.rows.length})</Btn>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Tổng số đồ trong kho" value={total} sub={`${activeItems.length} loại đang dùng`} />
        <Stat label="Sắp hết / hết hàng" value={lowRows.length} tone={lowRows.length ? 'amber' : 'slate'} sub={lowRows.slice(0, 3).map(r => itemLabel(r.item, r.size)).join(', ') || 'Không có'} />
      </div>
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-medium">Tồn kho hiện tại</div>
        {!rows.length ? <Empty>Chưa có loại đồ. Bấm "Danh mục đồ" để tạo.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {rows.map(r => (
              <li key={r.key} className="px-4 py-2.5 flex items-center justify-between gap-2 text-sm">
                <span>{r.item}{r.size && <span className="text-slate-500"> · size {r.size}</span>}</span>
                <span className="flex items-center gap-2">
                  {r.qty < 0 ? <Tag tone="rose"><AlertTriangle size={12} />Âm kho</Tag> : r.qty === 0 ? <Tag tone="rose">Hết</Tag> : r.qty <= r.low ? <Tag tone="amber">Sắp hết</Tag> : null}
                  <b className={`num w-10 text-right ${r.qty <= r.low ? 'text-rose-600' : ''}`}>{r.qty}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium">Phiếu nhập / xuất</div>
          <Btn variant="outline" onClick={csv} disabled={!list.length}><Download size={14} />Xuất CSV</Btn>
        </div>
        <div className="px-4 py-2 border-b border-slate-100">{ui}</div>
        <ErrorBox error={moves.error} />
        {!list.length ? <Empty>Không có phiếu trong khoảng này.</Empty> : (
          <>
            {imported > 0 && <div className="px-4 py-2 text-sm text-slate-600 bg-slate-50">Tiền nhập hàng trong kỳ: <b className="num">{money(imported)}</b></div>}
            <MoveList list={list} onPick={setMv} />
          </>
        )}
      </Card>
      {(dlg === 'nhap_kho' || dlg === 'hong_mat') && <StockModal mode={dlg} onClose={() => setDlg(null)} />}
      {dlg === 'items' && <ItemsModal onClose={() => setDlg(null)} />}
      {mv && <MoveDetail m={mv} onClose={() => setMv(null)} />}
    </div>
  );
}

function MoveList({ list, onPick }: { list: StockMove[]; onPick(m: StockMove): void }) {
  const tone = (t: StockMove['type']) => (t === 'nhap_kho' ? 'emerald' : t === 'xuat_cho_tai_xe' ? 'sky' : t === 'thu_hoi' ? 'amber' : 'rose');
  return (
    <ul className="divide-y divide-slate-100">
      {list.map(m => (
        <li key={m.id} className={`px-4 py-2.5 text-sm flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-50 ${m.deleted ? 'opacity-50' : ''}`} onClick={() => onPick(m)}>
          <div className="min-w-0">
            <div className={m.deleted ? 'line-through' : ''}><Tag tone={tone(m.type)}>{MOVE_LABEL[m.type]}</Tag> <b className="num">{m.qty}</b> × {itemLabel(m.itemName, m.size)}</div>
            <div className="text-xs text-slate-500 truncate">{[m.driverName, m.supplier, m.type === 'thu_hoi' && m.restock === false ? 'không nhập lại kho' : '', m.note, m.deleted ? 'Đã xoá: ' + (m.deletedReason || '') : ''].filter(Boolean).join(' · ')}</div>
          </div>
          <span className="text-xs text-slate-500 num shrink-0">{dateVN(m.date)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ================= Cấp phát ================= */
function IssueTab() {
  const [dlg, setDlg] = useState<null | 'issue' | 'return'>(null);
  const { from, to, ui } = useRange();
  const moves = useMovesRange(from, to);
  const [mv, setMv] = useState<StockMove | null>(null);
  const list = moves.rows.filter(m => m.type === 'xuat_cho_tai_xe' || m.type === 'thu_hoi').sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const issued = list.filter(m => m.type === 'xuat_cho_tai_xe' && !m.deleted).reduce((t, m) => t + m.qty, 0);
  const returned = list.filter(m => m.type === 'thu_hoi' && !m.deleted).reduce((t, m) => t + m.qty, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => setDlg('issue')}><Plus size={16} />Cấp đồ cho tài xế</Btn>
        <Btn variant="outline" onClick={() => setDlg('return')}>Thu hồi đồ</Btn>
      </div>
      <div className="grid grid-cols-2 gap-3"><Stat label="Đã cấp trong kỳ" value={issued} tone="sky" /><Stat label="Thu hồi trong kỳ" value={returned} /></div>
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-medium">Lịch sử cấp / thu hồi</div>
        <div className="px-4 py-2 border-b border-slate-100">{ui}</div>
        <ErrorBox error={moves.error} />
        {!list.length ? <Empty>Không có phiếu trong khoảng này.</Empty> : <MoveList list={list} onPick={setMv} />}
      </Card>
      {dlg && <IssueModal mode={dlg} onClose={() => setDlg(null)} />}
      {mv && <MoveDetail m={mv} onClose={() => setMv(null)} />}
    </div>
  );
}

/* ================= Thu tiền & cọc ================= */
function PaymentsTab() {
  const { sums } = useUniformBase();
  const { from, to, ui } = useRange();
  const pays = usePaymentsRange(from, to);
  const [q, setQ] = useState('');
  const [method, setMethod] = useState<'' | PayMethod>('');
  const [kind, setKind] = useState<'' | PayKind>('');
  const [showDel, setShowDel] = useState(false);
  const [dlg, setDlg] = useState(false);
  const [py, setPy] = useState<UniformPayment | null>(null);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return pays.rows.filter(p => (showDel || !p.deleted) && (!method || p.method === method) && (!kind || p.kind === kind)
      && (!k || p.driverName.toLowerCase().includes(k) || (p.collector || '').toLowerCase().includes(k) || (p.note || '').toLowerCase().includes(k)))
      .sort((a, b) => (b.date + b.time + b.createdAt).localeCompare(a.date + a.time + a.createdAt));
  }, [pays.rows, q, method, kind, showDel]);
  const live = list.filter(p => !p.deleted);
  const sum = (f: (p: UniformPayment) => boolean) => live.filter(f).reduce((t, p) => t + p.amount, 0);
  const inCoc = sum(p => p.kind === 'coc'), inBuy = sum(p => p.kind === 'mua_dut'), out = sum(p => p.kind === 'hoan_coc');
  const net = (m: PayMethod) => sum(p => p.method === m && p.kind !== 'hoan_coc') - sum(p => p.method === m && p.kind === 'hoan_coc');
  // Hoàn cọc cho người nộp cọc trước khi có kho (ghi trong hồ sơ cũ) làm số âm: không trừ vào tổng đang giữ.
  const held = sums.rows.reduce((t, s) => t + Math.max(0, depositHeld(s)), 0);
  function csv() {
    downloadCsv(`thu-tien-coc_${from}_${to}.csv`, toCsv(['Ngày', 'Giờ', 'Tài xế', 'Mã', 'Loại', 'Hình thức', 'Số tiền', 'Người thu/trả', 'Có ảnh', 'Ghi chú', 'Người nhập', 'Đã xoá', 'Lý do xoá'],
      list.map(p => [p.date, p.time, p.driverName, p.driverCode ?? '', PAY_KIND_LABEL[p.kind], PAY_METHOD_LABEL[p.method], p.kind === 'hoan_coc' ? -p.amount : p.amount, p.collector, p.hasProof ? 'Có' : '', p.note ?? '', p.createdBy, p.deleted ? 'Có' : '', p.deletedReason ?? ''])));
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => setDlg(true)}><Plus size={16} />Ghi thu tiền / hoàn cọc</Btn>
        <Btn variant="outline" onClick={csv} disabled={!list.length}><Download size={14} />Xuất CSV</Btn>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Thu cọc trong kỳ" value={money(inCoc)} tone="emerald" sub={inBuy ? `Mua đứt ${money(inBuy)}` : undefined} />
        <Stat label="Hoàn cọc trong kỳ" value={money(out)} tone={out ? 'rose' : 'slate'} />
        <Stat label="Thực thu trong kỳ" value={money(inCoc + inBuy - out)} sub={`Tiền mặt ${money(net('tien_mat'))} · CK ${money(net('chuyen_khoan'))}`} />
        <Stat label="Tổng cọc đang giữ" value={money(held)} tone="sky" sub="Tất cả tài xế, từ trước tới nay" />
      </div>
      <Card className="p-3 space-y-2">
        {ui}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Input placeholder="Tìm tài xế, người thu…" value={q} onChange={e => setQ(e.target.value)} className="col-span-2" />
          <Select value={kind} onChange={e => setKind(e.target.value as PayKind | '')}><option value="">Mọi loại</option>{(Object.keys(PAY_KIND_LABEL) as PayKind[]).map(k => <option key={k} value={k}>{PAY_KIND_LABEL[k]}</option>)}</Select>
          <Select value={method} onChange={e => setMethod(e.target.value as PayMethod | '')}><option value="">Mọi hình thức</option>{(Object.keys(PAY_METHOD_LABEL) as PayMethod[]).map(k => <option key={k} value={k}>{PAY_METHOD_LABEL[k]}</option>)}</Select>
        </div>
        <label className="text-xs text-slate-500 flex items-center gap-1"><input type="checkbox" checked={showDel} onChange={e => setShowDel(e.target.checked)} />Hiện khoản đã xoá</label>
      </Card>
      <Card className="overflow-hidden">
        <ErrorBox error={pays.error} />
        {!list.length ? <Empty>Không có khoản nào.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {list.map(p => (
              <li key={p.id} className={`px-4 py-2.5 text-sm flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 ${p.deleted ? 'opacity-50' : ''}`} onClick={() => setPy(p)}>
                <div className="min-w-0">
                  <div className={`font-medium truncate ${p.deleted ? 'line-through' : ''}`}>{p.driverName}</div>
                  <div className="text-xs text-slate-500">{dateVN(p.date)} {p.time} · {PAY_KIND_LABEL[p.kind]} · {PAY_METHOD_LABEL[p.method]} · {p.collector}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {p.hasProof && <span className="hidden sm:inline"><ProofButton paymentId={p.id} /></span>}
                  <b className={`num ${p.kind === 'hoan_coc' ? 'text-rose-600' : 'text-emerald-600'}`}>{p.kind === 'hoan_coc' ? '−' : '+'}{money(p.amount)}</b>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {dlg && <PaymentModal onClose={() => setDlg(false)} />}
      {py && <PaymentDetail p={py} onClose={() => setPy(null)} />}
    </div>
  );
}

/* ================= Theo tài xế ================= */
function DriversTab() {
  const { rows } = useDrivers();
  const { sumMap } = useUniformBase();
  const [q, setQ] = useState('');
  const [onlyActive, setOnlyActive] = useState(true);
  const [pick, setPick] = useState<Driver | null>(null);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter(d => d.name && (!onlyActive || isActiveDriver(d) || depositHeld(sumMap.get(d.id)) > 0) && (!k || d.name.toLowerCase().includes(k) || (d.phone || '').includes(k) || (d.code || '').toLowerCase().includes(k)))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [rows, q, onlyActive, sumMap]);
  return (
    <div className="space-y-3">
      <Card className="p-3 flex flex-wrap items-center gap-3">
        <Input placeholder="Tìm tên, SĐT, mã…" value={q} onChange={e => setQ(e.target.value)} className="sm:!w-64" />
        <label className="text-sm text-slate-600 flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={onlyActive} onChange={e => setOnlyActive(e.target.checked)} />Chỉ người đang làm (và người còn giữ cọc)</label>
      </Card>
      <Card className="overflow-hidden">
        {!list.length ? <Empty>Không có tài xế.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {list.map(d => {
              const s = sumMap.get(d.id);
              const h = holdingText(s);
              return (
                <li key={d.id} className="px-4 py-2.5 text-sm flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50" onClick={() => setPick(d)}>
                  <div className="min-w-0">
                    <div className="font-medium">{d.name} <span className="text-slate-400 font-normal">{attendanceCode(d)}</span> {!isActiveDriver(d) && <Tag>Đã nghỉ</Tag>}</div>
                    <div className="text-xs text-slate-500 truncate">{h || (d.shirtQuantity || d.helmetQuantity || d.boxQuantity ? `Dữ liệu cũ: áo ${d.shirtQuantity || 0}, mũ ${d.helmetQuantity || 0}, thùng ${d.boxQuantity || 0}` : 'Chưa cấp đồ')}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="num font-medium text-sky-700">{money(Math.max(0, depositHeld(s)))}</div>
                    <div className="text-[11px] text-slate-400">cọc đang giữ</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {pick && <Modal wide title={driverLabel(pick)} onClose={() => setPick(null)}><DriverUniformPanel driver={pick} /></Modal>}
    </div>
  );
}

/* ================= Tổng hợp cũ (từ hồ sơ tài xế) ================= */
function LegacyOverview() {
  const drivers = useDrivers();
  const expenses = useExpenses();
  const s = useMemo(() => {
    const all = drivers.rows;
    const sum = (f: (d: Driver) => number, list = all) => list.reduce((t, d) => t + (Number(f(d)) || 0), 0);
    const active = all.filter(isActiveDriver);
    const required = sum(d => d.uniformFeeRequired || 0);
    const paid = sum(d => d.uniformFeePaid || 0);
    const refunded = sum(d => d.refundAmount || 0, all.filter(d => d.isRevoked));
    const spent = expenses.rows.reduce((t, e) => t + (Number(e.amount) || 0), 0);
    const debtors = all.filter(d => !d.isRevoked && (d.uniformFeeRequired || 0) > (d.uniformFeePaid || 0))
      .sort((a, b) => ((b.uniformFeeRequired || 0) - (b.uniformFeePaid || 0)) - ((a.uniformFeeRequired || 0) - (a.uniformFeePaid || 0)));
    const missingKit = active.filter(d => !(d.shirtQuantity || 0) || !(d.helmetQuantity || 0) || !(d.boxQuantity || 0));
    return {
      shirts: sum(d => d.shirtQuantity || 0, active), helmets: sum(d => d.helmetQuantity || 0, active), boxes: sum(d => d.boxQuantity || 0, active),
      required, paid, refunded, spent, fund: paid - refunded - spent, debtors, missingKit, revoked: all.filter(d => d.isRevoked),
    };
  }, [drivers.rows, expenses.rows]);

  return (
    <>
      <div className="rounded-lg bg-slate-100 text-slate-600 text-sm px-3 py-2 mb-4">Số liệu ghi tay trong hồ sơ tài xế trước khi có kho. Giữ nguyên để đối chiếu, không tự đổi.</div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label="Cọc đã thu" value={money(s.paid)} tone="emerald" sub={`Phải thu ${money(s.required)}`} />
        <Stat label="Còn nợ cọc" value={money(Math.max(0, s.required - s.paid))} tone={s.required > s.paid ? 'rose' : 'slate'} sub={`${s.debtors.length} người`} />
        <Stat label="Đã hoàn cọc" value={money(s.refunded)} sub={`${s.revoked.length} hồ sơ thu hồi`} />
        <Stat label="Quỹ còn lại" value={money(s.fund)} tone="sky" sub={`Đã chi ${money(s.spent)}`} />
      </div>
      <div className="grid grid-cols-3 gap-3 mb-6">
        <Stat label="Áo đã cấp" value={s.shirts} /><Stat label="Mũ đã cấp" value={s.helmets} /><Stat label="Thùng đã cấp" value={s.boxes} />
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <div className="px-4 py-3 border-b border-slate-200 font-medium">Còn nợ cọc ({s.debtors.length})</div>
          {s.debtors.length === 0 ? <Empty>Không ai nợ.</Empty> : (
            <ul className="divide-y divide-slate-100">{s.debtors.map(d => (
              <li key={d.id} className="px-4 py-2 flex justify-between text-sm"><span>{d.name} <span className="text-slate-400">{d.code}</span></span><span className="text-rose-600 num">{money((d.uniformFeeRequired || 0) - (d.uniformFeePaid || 0))}</span></li>
            ))}</ul>
          )}
        </Card>
        <Card>
          <div className="px-4 py-3 border-b border-slate-200 font-medium">Chưa đủ áo, mũ, thùng ({s.missingKit.length})</div>
          {s.missingKit.length === 0 ? <Empty>Ai cũng đủ đồ.</Empty> : (
            <ul className="divide-y divide-slate-100">{s.missingKit.map(d => (
              <li key={d.id} className="px-4 py-2 flex justify-between items-center text-sm gap-2"><span>{d.name}</span><span className="flex gap-1">
                {!(d.shirtQuantity || 0) && <Tag tone="amber">Thiếu áo</Tag>}{!(d.helmetQuantity || 0) && <Tag tone="amber">Thiếu mũ</Tag>}{!(d.boxQuantity || 0) && <Tag tone="amber">Thiếu thùng</Tag>}
              </span></li>
            ))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
