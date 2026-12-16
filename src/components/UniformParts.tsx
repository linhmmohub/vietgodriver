import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Camera, Image as ImageIcon, X } from 'lucide-react';
import { useSession } from '../lib/session';
import { useDrivers } from '../lib/data';
import {
  useUniformItems, useStock, useDriverSummaries, useDriverMoves, useDriverPayments, recordUniform, saveItem,
  getProof, softDeleteMove, softDeletePayment,
} from '../lib/uniform';
import { compressImage } from '../lib/image';
import { Card, Btn, Field, Input, Select, Modal, Tag, Empty, ErrorBox, money, dateVN } from './ui';
import { isActiveDriver, attendanceCode, vnNow, type Driver } from '../../shared/model';
import {
  type UniformItem, type StockMove, type UniformPayment, type PayKind, type PayMethod, type MoveType, type DriverSummary,
  MOVE_LABEL, PAY_KIND_LABEL, PAY_METHOD_LABEL, holdKey, stockDocId, itemLabel, depositHeld, DEFAULT_ITEMS,
} from '../../shared/uniform';

/* ---------------- tiện ích ---------------- */
export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const nowHM = () => { const n = vnNow(); return `${String(n.hour).padStart(2, '0')}:${String(n.minute).padStart(2, '0')}`; };
const moneyInput = (v: number | undefined, set: (n: number) => void) => ({
  inputMode: 'numeric' as const, value: (Number(v) || 0).toLocaleString('vi-VN'),
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(Number(e.target.value.replace(/\D/g, '')) || 0),
});
export const driverLabel = (d: Pick<Driver, 'name' | 'code' | 'phone'>) => `${d.name} · ${attendanceCode(d) || d.code}`;

/* ---------------- chọn tài xế ---------------- */
export function DriverSelect({ value, onChange, disabled }: { value: string; onChange(d: Driver | null): void; disabled?: boolean }) {
  const { rows } = useDrivers();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return rows.filter(d => d.name && (!k || d.name.toLowerCase().includes(k) || (d.phone || '').includes(k) || (d.code || '').toLowerCase().includes(k) || (d.licensePlate || '').toLowerCase().includes(k)))
      .sort((a, b) => Number(isActiveDriver(b)) - Number(isActiveDriver(a)) || a.name.localeCompare(b.name, 'vi'));
  }, [rows, q]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
      <Input placeholder="Tìm tên, SĐT…" value={q} onChange={e => setQ(e.target.value)} disabled={disabled} />
      <Select value={value} disabled={disabled} onChange={e => onChange(rows.find(d => d.id === e.target.value) || null)}>
        <option value="">— Chọn tài xế —</option>
        {list.map(d => <option key={d.id} value={d.id}>{driverLabel(d)}{isActiveDriver(d) ? '' : ' (đã nghỉ)'}</option>)}
      </Select>
    </div>
  );
}

/* ---------------- dòng hàng ---------------- */
export interface Line { itemId: string; size: string; qty: number; unitCost?: number }
const blankLine = (): Line => ({ itemId: '', size: '', qty: 1 });

function LinesEditor({ lines, setLines, items, stockOf, holdOf, showCost }: {
  lines: Line[]; setLines(l: Line[]): void; items: UniformItem[]; stockOf?(k: string): number; holdOf?(k: string): number; showCost?: boolean;
}) {
  const upd = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <div className="space-y-2">
      {lines.map((l, i) => {
        const it = items.find(x => x.id === l.itemId);
        const k = l.itemId ? stockDocId(l.itemId, l.size) : '';
        const stock = k && stockOf ? stockOf(k) : null;
        const hold = k && holdOf ? holdOf(k) : null;
        return (
          <div key={i} className="rounded-lg border border-slate-200 p-2 grid grid-cols-6 gap-2 items-end">
            <div className="col-span-6 sm:col-span-2"><Field label="Loại đồ">
              <Select value={l.itemId} onChange={e => { const n = items.find(x => x.id === e.target.value); upd(i, { itemId: e.target.value, size: n?.sizes[0] || '' }); }}>
                <option value="">— Chọn —</option>{items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select></Field></div>
            <div className="col-span-2 sm:col-span-1"><Field label="Size">
              {it?.sizes.length ? <Select value={l.size} onChange={e => upd(i, { size: e.target.value })}>{it.sizes.map(s => <option key={s}>{s}</option>)}</Select>
                : <div className="py-2 text-sm text-slate-400">—</div>}
            </Field></div>
            <div className="col-span-2 sm:col-span-1"><Field label="Số lượng"><Input inputMode="numeric" value={l.qty || ''} onChange={e => upd(i, { qty: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field></div>
            {showCost && <div className="col-span-2 sm:col-span-1"><Field label="Giá nhập / cái"><Input {...moneyInput(l.unitCost, n => upd(i, { unitCost: n }))} /></Field></div>}
            <div className={`${showCost ? 'col-span-6 sm:col-span-1' : 'col-span-2 sm:col-span-2'} flex items-center justify-between gap-1 pb-1`}>
              <span className="text-xs text-slate-500">
                {stock !== null && <span className={stock < (l.qty || 0) ? 'text-rose-600 font-medium' : ''}>Tồn {stock}</span>}
                {hold !== null && <span className={hold < (l.qty || 0) ? 'text-rose-600 font-medium' : ''}> Đang giữ {hold}</span>}
              </span>
              {lines.length > 1 && <button type="button" className="p-2 text-slate-400 hover:text-rose-600" aria-label="Bỏ dòng" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
            </div>
          </div>
        );
      })}
      <Btn type="button" variant="outline" onClick={() => setLines([...lines, blankLine()])}><Plus size={14} />Thêm dòng</Btn>
    </div>
  );
}

/* ---------------- ảnh chứng từ ---------------- */
function ProofPicker({ value, onChange, required }: { value: string | null; onChange(v: string | null): void; required?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [size, setSize] = useState(0);
  async function pick(f?: File) {
    if (!f) return;
    setErr(null); setBusy(true);
    try { const r = await compressImage(f); onChange(r.dataUrl); setSize(r.bytes); } catch (e: any) { setErr(e.message); onChange(null); } finally { setBusy(false); }
  }
  return (
    <div>
      <span className="block text-xs font-medium text-slate-600 mb-1">Ảnh chứng từ {required ? <span className="text-rose-600">(bắt buộc khi chuyển khoản)</span> : '(không bắt buộc)'}</span>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      {value ? (
        <div className="flex items-center gap-3">
          <img src={value} alt="Chứng từ" className="h-20 w-20 object-cover rounded-lg border border-slate-200" />
          <div className="text-xs text-slate-500">Đã nén còn {Math.round(size / 1024)} KB</div>
          <Btn type="button" variant="ghost" onClick={() => onChange(null)}><X size={14} />Bỏ ảnh</Btn>
        </div>
      ) : (
        <Btn type="button" variant="outline" disabled={busy} onClick={() => ref.current?.click()}><Camera size={14} />{busy ? 'Đang nén ảnh…' : 'Chụp / chọn ảnh'}</Btn>
      )}
      {err && <div className="text-xs text-rose-600 mt-1">{err}</div>}
    </div>
  );
}

/* ---------------- khoản thu ---------------- */
export interface PayDraft { kind: PayKind; method: PayMethod; amount: number; date: string; time: string; collector: string; note: string }
export const blankPay = (collector: string, kind: PayKind = 'coc'): PayDraft => ({ kind, method: 'tien_mat', amount: 0, date: vnNow().date, time: nowHM(), collector, note: '' });

function PaymentFields({ p, set, proof, setProof, kinds }: { p: PayDraft; set(p: PayDraft): void; proof: string | null; setProof(v: string | null): void; kinds?: PayKind[] }) {
  const u = (x: Partial<PayDraft>) => set({ ...p, ...x });
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      <Field label="Loại"><Select value={p.kind} onChange={e => u({ kind: e.target.value as PayKind })}>{(kinds || (Object.keys(PAY_KIND_LABEL) as PayKind[])).map(k => <option key={k} value={k}>{PAY_KIND_LABEL[k]}</option>)}</Select></Field>
      <Field label="Hình thức"><Select value={p.method} onChange={e => u({ method: e.target.value as PayMethod })}>{(Object.keys(PAY_METHOD_LABEL) as PayMethod[]).map(k => <option key={k} value={k}>{PAY_METHOD_LABEL[k]}</option>)}</Select></Field>
      <Field label="Số tiền (đ)"><Input {...moneyInput(p.amount, n => u({ amount: n }))} /></Field>
      <Field label="Ngày"><Input type="date" value={p.date} onChange={e => u({ date: e.target.value })} /></Field>
      <Field label="Giờ"><Input type="time" value={p.time} onChange={e => u({ time: e.target.value })} /></Field>
      <Field label={p.kind === 'hoan_coc' ? 'Người trả' : 'Người thu'}><Input value={p.collector} onChange={e => u({ collector: e.target.value })} /></Field>
      <div className="col-span-2 sm:col-span-3"><Field label="Ghi chú"><Input value={p.note} onChange={e => u({ note: e.target.value })} placeholder="VD: nội dung chuyển khoản, số tài khoản cuối…" /></Field></div>
      <div className="col-span-2 sm:col-span-3"><ProofPicker value={proof} onChange={setProof} required={p.method === 'chuyen_khoan'} /></div>
    </div>
  );
}
function payError(p: PayDraft, proof: string | null) {
  if (!(p.amount > 0)) return 'Nhập số tiền.';
  if (!p.date) return 'Chọn ngày.';
  if (p.method === 'chuyen_khoan' && !proof) return 'Chuyển khoản cần ảnh chụp màn hình giao dịch.';
  if (!p.collector.trim()) return 'Nhập người thu / người trả.';
  return null;
}
const toPayment = (p: PayDraft, d: Driver) => ({
  driverId: d.id, driverName: d.name, driverCode: d.code || '', date: p.date, time: p.time, amount: p.amount, kind: p.kind, method: p.method,
  collector: p.collector.trim(), note: p.note.trim(),
});

/* ---------------- dữ liệu dùng chung ---------------- */
export function useUniformBase() {
  const items = useUniformItems();
  const stock = useStock();
  const sums = useDriverSummaries();
  const activeItems = useMemo(() => items.rows.filter(i => i.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'vi')), [items.rows]);
  const stockMap = useMemo(() => new Map(stock.rows.map(s => [s.id, Number(s.qty) || 0])), [stock.rows]);
  const sumMap = useMemo(() => new Map(sums.rows.map(s => [s.id, s])), [sums.rows]);
  return { items, stock, sums, activeItems, stockMap, sumMap, error: items.error || stock.error || sums.error };
}

/* ---------------- cấp phát / thu hồi ---------------- */
export function IssueModal({ mode, driver: d0, onClose }: { mode: 'issue' | 'return'; driver?: Driver | null; onClose(): void }) {
  const { me } = useSession();
  const { activeItems, stockMap, sumMap } = useUniformBase();
  const [driver, setDriver] = useState<Driver | null>(d0 || null);
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [date, setDate] = useState(vnNow().date);
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(true);
  const [withPay, setWithPay] = useState(mode === 'issue');
  const [pay, setPay] = useState<PayDraft>(() => blankPay(me!.name, mode === 'issue' ? 'coc' : 'hoan_coc'));
  const [touched, setTouched] = useState(false);
  const [proof, setProof] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sum = driver ? sumMap.get(driver.id) : undefined;
  const holdOf = (k: string) => Number(sum?.items?.[k] || 0);

  // Tự tính số tiền theo đơn giá cọc / giá bán của từng loại (sửa tay được)
  const suggested = useMemo(() => lines.reduce((t, l) => {
    const it = activeItems.find(x => x.id === l.itemId);
    return t + (it ? (pay.kind === 'mua_dut' ? it.price : it.deposit) * (l.qty || 0) : 0);
  }, 0), [lines, activeItems, pay.kind]);
  useEffect(() => { if (!touched && pay.kind !== 'hoan_coc') setPay(p => ({ ...p, amount: suggested })); }, [suggested, touched, pay.kind]);
  useEffect(() => { if (mode === 'return' && !touched && sum) setPay(p => ({ ...p, amount: Math.max(0, depositHeld(sum)) })); }, [mode, sum, touched]);

  async function save() {
    setErr(null);
    if (!driver) return setErr('Chọn tài xế.');
    const good = lines.filter(l => l.itemId && l.qty > 0);
    if (!good.length) return setErr('Chọn ít nhất 1 loại đồ và số lượng.');
    for (const l of good) {
      const it = activeItems.find(x => x.id === l.itemId)!;
      if (it.sizes.length && !l.size) return setErr(`Chọn size cho ${it.name}.`);
    }
    if (withPay) { const e = payError(pay, proof); if (e) return setErr(e); }
    const k = (l: Line) => stockDocId(l.itemId, l.size);
    if (mode === 'issue') {
      const short = good.filter(l => (stockMap.get(k(l)) || 0) < l.qty);
      if (short.length && !confirm(`Kho không đủ: ${short.map(l => itemLabel(activeItems.find(x => x.id === l.itemId)!.name, l.size)).join(', ')}.\nVẫn cấp (tồn kho sẽ bị âm, nên nhập kho bổ sung)?`)) return;
    } else {
      const over = good.filter(l => holdOf(holdKey(l.itemId, l.size)) < l.qty);
      if (over.length && !confirm(`${driver.name} đang giữ ít hơn số thu hồi (${over.map(l => itemLabel(activeItems.find(x => x.id === l.itemId)!.name, l.size)).join(', ')}).\nCó thể đồ được cấp trước khi dùng kho mới. Vẫn ghi?`)) return;
      if (withPay && pay.kind === 'hoan_coc' && pay.amount > depositHeld(sum) && !confirm(`Hoàn ${money(pay.amount)} nhiều hơn số cọc đang giữ trong kho mới (${money(depositHeld(sum))}). Vẫn ghi?`)) return;
    }
    setBusy(true);
    try {
      await recordUniform(me!, {
        moves: good.map(l => {
          const it = activeItems.find(x => x.id === l.itemId)!;
          return {
            type: (mode === 'issue' ? 'xuat_cho_tai_xe' : 'thu_hoi') as MoveType, date, itemId: it.id, itemName: it.name, size: it.sizes.length ? l.size : '', qty: l.qty,
            driverId: driver.id, driverName: driver.name, driverCode: driver.code || '', note: note.trim(), ...(mode === 'return' ? { restock } : {}),
          };
        }),
        payment: withPay ? toPayment(pay, driver) : null,
        proofDataUrl: withPay ? proof : null,
      });
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal wide title={mode === 'issue' ? 'Cấp đồ cho tài xế' : 'Thu hồi đồ từ tài xế'} onClose={onClose}
      footer={<><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <ErrorBox error={err} />
      {!activeItems.length ? <Empty>Chưa có danh mục đồ. Vào tab "Tồn kho" → "Danh mục đồ" để tạo trước.</Empty> : (
        <div className="space-y-4">
          <Field label="Tài xế"><DriverSelect value={driver?.id || ''} onChange={setDriver} disabled={!!d0} /></Field>
          {driver && sum && <div className="text-xs text-slate-500">Đang giữ: {holdingText(sum) || 'chưa có'} · Cọc đang giữ {money(depositHeld(sum))}</div>}
          <LinesEditor lines={lines} setLines={setLines} items={activeItems} stockOf={mode === 'issue' ? k => stockMap.get(k) || 0 : undefined} holdOf={mode === 'return' && driver ? holdOf : undefined} />
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={mode === 'issue' ? 'Ngày cấp' : 'Ngày thu hồi'}><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
            <Field label="Ghi chú"><Input value={note} onChange={e => setNote(e.target.value)} /></Field>
          </div>
          {mode === 'return' && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-amber-500" checked={restock} onChange={e => setRestock(e.target.checked)} />Đồ còn dùng được — nhập lại vào kho</label>
          )}
          <div className="rounded-lg border border-slate-200 p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-5 w-5 accent-amber-500" checked={withPay} onChange={e => setWithPay(e.target.checked)} />
              {mode === 'issue' ? 'Thu tiền luôn (cọc / mua đứt)' : 'Hoàn cọc luôn'}</label>
            {withPay && <PaymentFields p={pay} set={p => { setTouched(true); setPay(p); }} proof={proof} setProof={setProof} kinds={mode === 'issue' ? ['coc', 'mua_dut'] : ['hoan_coc']} />}
            {withPay && mode === 'issue' && touched && suggested !== pay.amount && <button type="button" className="text-xs underline text-slate-500" onClick={() => { setTouched(false); }}>Tính lại theo đơn giá: {money(suggested)}</button>}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- nhập kho / xuất huỷ ---------------- */
export function StockModal({ mode, onClose }: { mode: 'nhap_kho' | 'hong_mat'; onClose(): void }) {
  const { me } = useSession();
  const { activeItems, stockMap } = useUniformBase();
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [date, setDate] = useState(vnNow().date);
  const [supplier, setSupplier] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = lines.reduce((t, l) => t + (l.unitCost || 0) * (l.qty || 0), 0);
  async function save() {
    setErr(null);
    const good = lines.filter(l => l.itemId && l.qty > 0);
    if (!good.length) return setErr('Chọn ít nhất 1 loại đồ và số lượng.');
    if (mode === 'hong_mat' && !note.trim()) return setErr('Ghi lý do hỏng / mất.');
    setBusy(true);
    try {
      await recordUniform(me!, {
        moves: good.map(l => {
          const it = activeItems.find(x => x.id === l.itemId)!;
          return { type: mode as MoveType, date, itemId: it.id, itemName: it.name, size: it.sizes.length ? l.size : '', qty: l.qty, note: note.trim(), ...(mode === 'nhap_kho' ? { unitCost: l.unitCost || 0, supplier: supplier.trim() } : {}) };
        }),
      });
      onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal wide title={mode === 'nhap_kho' ? 'Nhập kho' : 'Xuất huỷ (hỏng / mất)'} onClose={onClose}
      footer={<><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <ErrorBox error={err} />
      {!activeItems.length ? <Empty>Chưa có danh mục đồ. Bấm "Danh mục đồ" để tạo trước.</Empty> : (
        <div className="space-y-4">
          <LinesEditor lines={lines} setLines={setLines} items={activeItems} stockOf={k => stockMap.get(k) || 0} showCost={mode === 'nhap_kho'} />
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Ngày"><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
            {mode === 'nhap_kho' && <Field label="Nhà cung cấp"><Input value={supplier} onChange={e => setSupplier(e.target.value)} /></Field>}
            <Field label={mode === 'nhap_kho' ? 'Ghi chú' : 'Lý do'}><Input value={note} onChange={e => setNote(e.target.value)} /></Field>
          </div>
          {mode === 'nhap_kho' && <div className="text-sm text-slate-600">Tổng tiền nhập: <b className="num">{money(total)}</b> <span className="text-xs text-slate-400">(ghi khoản chi ở trang Thu chi nếu cần)</span></div>}
        </div>
      )}
    </Modal>
  );
}

/* ---------------- danh mục ---------------- */
export function ItemsModal({ onClose }: { onClose(): void }) {
  const { me } = useSession();
  const { items } = useUniformBase();
  const [edit, setEdit] = useState<Partial<UniformItem> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = [...items.rows].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name, 'vi'));
  async function save() {
    if (!edit?.name?.trim()) return setErr('Nhập tên loại đồ.');
    if (items.rows.some(i => i.id !== edit.id && i.name.trim().toLowerCase() === edit.name!.trim().toLowerCase())) return setErr('Đã có loại đồ trùng tên.');
    setBusy(true); setErr(null);
    try { await saveItem(me!, edit as UniformItem); setEdit(null); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function seed() {
    setBusy(true);
    try { for (const it of DEFAULT_ITEMS) await saveItem(me!, it); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal wide title="Danh mục đồ" onClose={onClose} footer={<Btn variant="ghost" onClick={onClose}>Đóng</Btn>}>
      <ErrorBox error={err} />
      {edit ? (
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Tên loại đồ"><Input value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="VD: Áo phông" /></Field>
            <Field label="Các size" hint="Cách nhau dấu phẩy. Bỏ trống nếu không có size."><Input value={(edit.sizes || []).join(', ')} onChange={e => setEdit({ ...edit, sizes: e.target.value.split(',').map(s => s.trim()) })} placeholder="M, L, XL, XXL" /></Field>
            <Field label="Tiền cọc / cái (đ)"><Input {...moneyInput(edit.deposit, n => setEdit({ ...edit, deposit: n }))} /></Field>
            <Field label="Giá bán đứt / cái (đ)"><Input {...moneyInput(edit.price, n => setEdit({ ...edit, price: n }))} /></Field>
            <Field label="Cảnh báo khi tồn dưới"><Input inputMode="numeric" value={edit.lowStock ?? 0} onChange={e => setEdit({ ...edit, lowStock: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field>
            <label className="flex items-center gap-2 text-sm self-end pb-2"><input type="checkbox" className="h-5 w-5 accent-amber-500" checked={edit.active !== false} onChange={e => setEdit({ ...edit, active: e.target.checked })} />Đang dùng</label>
          </div>
          <div className="flex justify-end gap-2"><Btn variant="ghost" onClick={() => setEdit(null)}>Quay lại</Btn><Btn onClick={save} disabled={busy}>Lưu loại đồ</Btn></div>
        </div>
      ) : (
        <div className="space-y-3">
          {!list.length && <div className="rounded-lg bg-amber-50 text-amber-800 text-sm p-3">Chưa có loại đồ nào. <button className="underline font-medium" disabled={busy} onClick={seed}>Tạo nhanh danh mục mẫu</button> (Áo khoác, Áo phông, Mũ, Thùng giữ nhiệt, Áo mưa — giá để 0, sửa sau).</div>}
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {list.map(i => (
              <li key={i.id} className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50" onClick={() => setEdit(i)}>
                <div className="min-w-0"><div className="font-medium text-sm">{i.name} {i.active === false && <Tag>Ngừng dùng</Tag>}</div>
                  <div className="text-xs text-slate-500">{i.sizes.length ? 'Size ' + i.sizes.join(', ') : 'Không size'} · Cọc {money(i.deposit)} · Bán {money(i.price)}</div></div>
                <span className="text-xs text-slate-400 shrink-0">Sửa</span>
              </li>
            ))}
          </ul>
          <Btn onClick={() => setEdit({ name: '', sizes: [], deposit: 0, price: 0, lowStock: 3, active: true })}><Plus size={14} />Thêm loại đồ</Btn>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- ghi thu / hoàn cọc riêng ---------------- */
export function PaymentModal({ driver: d0, kind = 'coc', onClose }: { driver?: Driver | null; kind?: PayKind; onClose(): void }) {
  const { me } = useSession();
  const { sumMap } = useUniformBase();
  const [driver, setDriver] = useState<Driver | null>(d0 || null);
  const [pay, setPay] = useState<PayDraft>(() => blankPay(me!.name, kind));
  const [proof, setProof] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sum = driver ? sumMap.get(driver.id) : undefined;
  async function save() {
    setErr(null);
    if (!driver) return setErr('Chọn tài xế.');
    const e = payError(pay, proof); if (e) return setErr(e);
    if (pay.kind === 'hoan_coc' && pay.amount > depositHeld(sum) && !confirm(`Hoàn ${money(pay.amount)} nhiều hơn số cọc đang giữ trong kho mới (${money(depositHeld(sum))}). Vẫn ghi?`)) return;
    setBusy(true);
    try { await recordUniform(me!, { payment: toPayment(pay, driver), proofDataUrl: proof }); onClose(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Modal wide title="Ghi thu tiền / hoàn cọc" onClose={onClose}
      footer={<><Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <ErrorBox error={err} />
      <div className="space-y-4">
        <Field label="Tài xế"><DriverSelect value={driver?.id || ''} onChange={setDriver} disabled={!!d0} /></Field>
        {driver && <div className="text-xs text-slate-500">Cọc đang giữ: {money(depositHeld(sum))}</div>}
        <PaymentFields p={pay} set={setPay} proof={proof} setProof={setProof} />
      </div>
    </Modal>
  );
}

/* ---------------- xem chi tiết + xoá ---------------- */
export function ProofButton({ paymentId }: { paymentId: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try { setUrl(await getProof(paymentId)); } catch (e: any) { alert(e.message); } finally { setBusy(false); }
  }
  return (
    <>
      <Btn type="button" variant="outline" disabled={busy} onClick={e => { e.stopPropagation(); open(); }}><ImageIcon size={14} />{busy ? 'Đang tải…' : 'Xem ảnh'}</Btn>
      {url !== undefined && (
        <div className="fixed inset-0 z-[60] bg-slate-900/80 flex items-center justify-center p-3" onClick={e => { e.stopPropagation(); setUrl(undefined); }}>
          {url ? <img src={url} alt="Chứng từ" className="max-h-full max-w-full rounded-lg" /> : <div className="text-white">Không tìm thấy ảnh.</div>}
        </div>
      )}
    </>
  );
}

export function PaymentDetail({ p, onClose }: { p: UniformPayment; onClose(): void }) {
  const { me } = useSession();
  const [err, setErr] = useState<string | null>(null);
  async function del() {
    const r = prompt('Lý do xoá khoản này? (bắt buộc)', '');
    if (!r?.trim()) return;
    try { await softDeletePayment(me!, p, r.trim()); onClose(); } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal title={`${PAY_KIND_LABEL[p.kind]} · ${p.driverName}`} onClose={onClose}
      footer={<>{me!.role === 'admin' && !p.deleted && <Btn variant="ghost" className="mr-auto !text-rose-600" onClick={del}><Trash2 size={14} />Xoá</Btn>}<Btn variant="ghost" onClick={onClose}>Đóng</Btn></>}>
      <ErrorBox error={err} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-slate-500">Số tiền</dt><dd className={`font-semibold num ${p.kind === 'hoan_coc' ? 'text-rose-600' : 'text-emerald-600'}`}>{p.kind === 'hoan_coc' ? '−' : ''}{money(p.amount)}</dd>
        <dt className="text-slate-500">Thời gian</dt><dd>{dateVN(p.date)} {p.time}</dd>
        <dt className="text-slate-500">Hình thức</dt><dd>{PAY_METHOD_LABEL[p.method]}</dd>
        <dt className="text-slate-500">{p.kind === 'hoan_coc' ? 'Người trả' : 'Người thu'}</dt><dd>{p.collector}</dd>
        {p.note && <><dt className="text-slate-500">Ghi chú</dt><dd>{p.note}</dd></>}
        <dt className="text-slate-500">Người nhập</dt><dd>{p.createdBy} · {new Date(p.createdAt).toLocaleString('vi-VN')}</dd>
        {p.deleted && <><dt className="text-rose-600">Đã xoá</dt><dd className="text-rose-600">{p.deletedBy}: {p.deletedReason}</dd></>}
      </dl>
      <div className="mt-4">{p.hasProof ? <ProofButton paymentId={p.id} /> : <span className="text-sm text-slate-400">Không có ảnh chứng từ.</span>}</div>
    </Modal>
  );
}

export function MoveDetail({ m, onClose }: { m: StockMove; onClose(): void }) {
  const { me } = useSession();
  const [err, setErr] = useState<string | null>(null);
  async function del() {
    const r = prompt('Lý do xoá phiếu này? (bắt buộc)', '');
    if (!r?.trim()) return;
    try { await softDeleteMove(me!, m, r.trim()); onClose(); } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal title={`${MOVE_LABEL[m.type]} · ${itemLabel(m.itemName, m.size)}`} onClose={onClose}
      footer={<>{me!.role === 'admin' && !m.deleted && <Btn variant="ghost" className="mr-auto !text-rose-600" onClick={del}><Trash2 size={14} />Xoá</Btn>}<Btn variant="ghost" onClick={onClose}>Đóng</Btn></>}>
      <ErrorBox error={err} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-slate-500">Số lượng</dt><dd className="font-semibold num">{m.qty}</dd>
        <dt className="text-slate-500">Ngày</dt><dd>{dateVN(m.date)}</dd>
        {m.driverName && <><dt className="text-slate-500">Tài xế</dt><dd>{m.driverName}</dd></>}
        {m.type === 'thu_hoi' && <><dt className="text-slate-500">Nhập lại kho</dt><dd>{m.restock === false ? 'Không (đồ hỏng)' : 'Có'}</dd></>}
        {m.type === 'nhap_kho' && <><dt className="text-slate-500">Giá nhập</dt><dd>{money(m.unitCost)} / cái · {m.supplier || '—'}</dd></>}
        {m.note && <><dt className="text-slate-500">Ghi chú</dt><dd>{m.note}</dd></>}
        <dt className="text-slate-500">Người nhập</dt><dd>{m.createdBy} · {new Date(m.createdAt).toLocaleString('vi-VN')}</dd>
        {m.deleted && <><dt className="text-rose-600">Đã xoá</dt><dd className="text-rose-600">{m.deletedBy}: {m.deletedReason}</dd></>}
      </dl>
    </Modal>
  );
}

/* ---------------- theo từng tài xế ---------------- */
export function holdingText(s?: DriverSummary | null) {
  if (!s?.items) return '';
  return Object.entries(s.items).filter(([, n]) => Number(n) > 0).map(([k, n]) => `${n} ${s.labels?.[k] || k}`).join(', ');
}

export function LegacyBlock({ d }: { d: Driver }) {
  const has = d.shirtQuantity || d.helmetQuantity || d.boxQuantity || d.uniformFeeRequired || d.uniformFeePaid || d.isRevoked;
  if (!has) return null;
  return (
    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm">
      <div className="text-xs font-medium text-slate-500 mb-1">Dữ liệu cũ (ghi trong hồ sơ trước khi có kho)</div>
      <div>Áo {d.shirtQuantity || 0}{d.shirtSize ? ` (size ${d.shirtSize})` : ''} · Mũ {d.helmetQuantity || 0} · Thùng {d.boxQuantity || 0}</div>
      <div>Cọc phải thu {money(d.uniformFeeRequired)} · Đã thu {money(d.uniformFeePaid)}{d.paymentDate ? ` (${dateVN(d.paymentDate)})` : ''}</div>
      {d.isRevoked && <div className="text-rose-600">Đã thu hồi {d.revocationDate ? dateVN(d.revocationDate) : ''} · Hoàn {money(d.refundAmount)}{d.revocationReasonDetail ? ` · ${d.revocationReasonDetail}` : ''}</div>}
    </div>
  );
}

export function DriverUniformPanel({ driver }: { driver: Driver }) {
  const { sumMap } = useUniformBase();
  const moves = useDriverMoves(driver.id);
  const pays = useDriverPayments(driver.id);
  const [dlg, setDlg] = useState<null | 'issue' | 'return' | 'pay'>(null);
  const [showDel, setShowDel] = useState(false);
  const [mv, setMv] = useState<StockMove | null>(null);
  const [py, setPy] = useState<UniformPayment | null>(null);
  const s = sumMap.get(driver.id);
  const held = Object.entries(s?.items || {}).filter(([, n]) => Number(n) !== 0);
  const hist = useMemo(() => [
    ...moves.rows.map(m => ({ t: m.date + (m.createdAt || ''), kind: 'm' as const, m })),
    ...pays.rows.map(p => ({ t: p.date + ' ' + (p.time || '') + (p.createdAt || ''), kind: 'p' as const, p })),
  ].filter(x => showDel || !(x.kind === 'm' ? x.m.deleted : x.p.deleted)).sort((a, b) => b.t.localeCompare(a.t)), [moves.rows, pays.rows, showDel]);
  return (
    <div className="space-y-4">
      <ErrorBox error={moves.error || pays.error} />
      <div className="grid grid-cols-3 gap-2">
        <Card className="p-3"><div className="text-xs text-slate-500">Cọc đã nộp</div><div className="font-semibold num text-emerald-600">{money(s?.depositPaid)}</div></Card>
        <Card className="p-3"><div className="text-xs text-slate-500">Đã hoàn</div><div className="font-semibold num">{money(s?.depositRefunded)}</div></Card>
        <Card className="p-3"><div className="text-xs text-slate-500">Cọc đang giữ</div><div className="font-semibold num text-sky-600">{money(Math.max(0, depositHeld(s)))}</div>{depositHeld(s) < 0 && <div className="text-[11px] text-slate-500">Đã hoàn {money(-depositHeld(s))} từ cọc cũ</div>}</Card>
      </div>
      {(s?.purchased || 0) > 0 && <div className="text-sm text-slate-600">Mua đứt: <b className="num">{money(s?.purchased)}</b></div>}
      <div>
        <div className="text-xs font-medium text-slate-500 mb-1">Đồ đang giữ</div>
        {held.length ? <div className="flex flex-wrap gap-1.5">{held.map(([k, n]) => <Tag key={k} tone={Number(n) < 0 ? 'rose' : 'emerald'}>{n} × {s?.labels?.[k] || k}</Tag>)}</div> : <div className="text-sm text-slate-400">Chưa có (theo kho mới).</div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => setDlg('issue')}><Plus size={14} />Cấp đồ</Btn>
        <Btn variant="outline" onClick={() => setDlg('pay')}>Thu tiền / hoàn cọc</Btn>
        <Btn variant="outline" onClick={() => setDlg('return')}>Thu hồi đồ</Btn>
      </div>
      <LegacyBlock d={driver} />
      <div>
        <div className="flex items-center justify-between mb-1"><div className="text-xs font-medium text-slate-500">Lịch sử</div>
          <label className="text-xs text-slate-500 flex items-center gap-1"><input type="checkbox" checked={showDel} onChange={e => setShowDel(e.target.checked)} />Hiện phiếu đã xoá</label></div>
        {!hist.length ? <div className="text-sm text-slate-400 py-3">Chưa có giao dịch.</div> : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {hist.map(x => x.kind === 'm' ? (
              <li key={'m' + x.m.id} className={`px-3 py-2 text-sm flex justify-between gap-2 cursor-pointer hover:bg-slate-50 ${x.m.deleted ? 'opacity-50 line-through' : ''}`} onClick={() => setMv(x.m)}>
                <span>{MOVE_LABEL[x.m.type]}: {x.m.qty} × {itemLabel(x.m.itemName, x.m.size)}</span><span className="text-slate-500 num shrink-0">{dateVN(x.m.date)}</span>
              </li>
            ) : (
              <li key={'p' + x.p.id} className={`px-3 py-2 text-sm flex justify-between gap-2 cursor-pointer hover:bg-slate-50 ${x.p.deleted ? 'opacity-50 line-through' : ''}`} onClick={() => setPy(x.p)}>
                <span>{PAY_KIND_LABEL[x.p.kind]} · {PAY_METHOD_LABEL[x.p.method]}{x.p.hasProof ? ' · có ảnh' : ''}</span>
                <span className={`num shrink-0 ${x.p.kind === 'hoan_coc' ? 'text-rose-600' : 'text-emerald-600'}`}>{x.p.kind === 'hoan_coc' ? '−' : '+'}{money(x.p.amount)} <span className="text-slate-500">{dateVN(x.p.date)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {(dlg === 'issue' || dlg === 'return') && <IssueModal mode={dlg} driver={driver} onClose={() => setDlg(null)} />}
      {dlg === 'pay' && <PaymentModal driver={driver} onClose={() => setDlg(null)} />}
      {mv && <MoveDetail m={mv} onClose={() => setMv(null)} />}
      {py && <PaymentDetail p={py} onClose={() => setPy(null)} />}
    </div>
  );
}
