import { collection, doc, getDoc, query, where, writeBatch, increment, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import { useShared, audit } from './data';
import type { Me } from './session';
import {
  UCOL, type UniformItem, type StockMove, type UniformPayment, type StockRow, type DriverSummary,
  stockDelta, holdDelta, payDelta, valueDelta, holdKey, stockDocId, itemLabel, MOVE_LABEL, PAY_KIND_LABEL,
} from '../../shared/uniform';
import { money } from '../components/ui';

/* ---------- Đọc (dùng chung kết nối, xem lib/data.ts) ---------- */
export const useUniformItems = () => useShared<UniformItem>('u:items', () => collection(db, UCOL.items));
export const useStock = () => useShared<StockRow>('u:stock', () => collection(db, UCOL.stock));
export const useDriverSummaries = () => useShared<DriverSummary>('u:summary', () => collection(db, UCOL.summary));
export const useMovesRange = (from: string, to: string) =>
  useShared<StockMove>(from && to ? `u:mv:${from}:${to}` : null, () => query(collection(db, UCOL.moves), where('date', '>=', from), where('date', '<=', to)));
export const usePaymentsRange = (from: string, to: string) =>
  useShared<UniformPayment>(from && to ? `u:pay:${from}:${to}` : null, () => query(collection(db, UCOL.payments), where('date', '>=', from), where('date', '<=', to)));
export const useDriverMoves = (driverId: string) =>
  useShared<StockMove>(driverId ? `u:mvd:${driverId}` : null, () => query(collection(db, UCOL.moves), where('driverId', '==', driverId)));
export const useDriverPayments = (driverId: string) =>
  useShared<UniformPayment>(driverId ? `u:payd:${driverId}` : null, () => query(collection(db, UCOL.payments), where('driverId', '==', driverId)));

/** Ảnh chứng từ chỉ tải khi bấm xem (không nằm trong danh sách). */
export async function getProof(paymentId: string): Promise<string | null> {
  const s = await getDoc(doc(db, UCOL.proofs, paymentId));
  return s.exists() ? String(s.data().dataUrl || '') || null : null;
}

const nowIso = () => new Date().toISOString();
export const newId = (col: string) => doc(collection(db, col)).id;

/* ---------- Ghi ---------- */
export async function saveItem(me: Me, it: Partial<UniformItem> & { name: string }) {
  const isNew = !it.id;
  const id = it.id || newId(UCOL.items);
  const b = writeBatch(db);
  const sizes = [...new Set((it.sizes || []).map(s => s.trim().toUpperCase()).filter(Boolean))];
  const sizePrices: Record<string, number> = {};
  for (const s of sizes) { const v = Number(it.sizePrices?.[s]) || 0; if (v > 0) sizePrices[s] = v; }
  const { deposit: _d, price: _p, sizePrices: _sp, ...rest } = it;
  b.set(doc(db, UCOL.items, id), {
    ...rest, id, name: it.name.trim(), sizes, issuePrice: Number(it.issuePrice) || 0, sizePrices, refundable: it.refundable !== false,
    lowStock: Number(it.lowStock) || 0, active: it.active !== false, updatedAt: nowIso(), ...(isNew ? { createdAt: nowIso() } : {}),
  }, { merge: true });
  if (!isNew) b.update(doc(db, UCOL.items, id), { sizePrices }); // thay hẳn bảng giá theo size (xoá giá size đã bỏ)
  await b.commit();
  await audit(me, isNew ? 'UNIFORM_ITEM_CREATE' : 'UNIFORM_ITEM_UPDATE', `${isNew ? 'Thêm' : 'Sửa'} loại đồ ${it.name}`);
  return id;
}

type NewMove = Omit<StockMove, 'id' | 'createdAt' | 'createdBy'>;
type NewPayment = Omit<UniformPayment, 'id' | 'createdAt' | 'createdBy' | 'hasProof'>;

/** Cộng dồn thay đổi theo từng bảng tổng để mỗi tài liệu chỉ ghi 1 lần trong 1 lô. */
type Setter = { set(ref: any, data: any, opts?: any): unknown };
function applyTotals(b: Setter, moves: Pick<StockMove, 'type' | 'qty' | 'restock' | 'itemId' | 'itemName' | 'size' | 'driverId' | 'driverName' | 'unitPrice' | 'refundable' | 'unitCost'>[], pays: Pick<UniformPayment, 'kind' | 'amount' | 'driverId' | 'driverName'>[], sign: 1 | -1) {
  const t = nowIso();
  const stock = new Map<string, { itemId: string; itemName: string; size: string; d: number; lastCost?: number }>();
  type Acc = { driverName?: string; items: Record<string, number>; labels: Record<string, string>; depositPaid: number; depositRefunded: number; purchased: number; issuedValue: number; returnedValue: number; refundableHeld: number };
  const drv = new Map<string, Acc>();
  const dget = (id: string, name?: string) => {
    let x = drv.get(id);
    if (!x) { x = { driverName: name, items: {}, labels: {}, depositPaid: 0, depositRefunded: 0, purchased: 0, issuedValue: 0, returnedValue: 0, refundableHeld: 0 }; drv.set(id, x); }
    return x;
  };
  for (const m of moves) {
    const k = stockDocId(m.itemId, m.size);
    const s = stock.get(k) || { itemId: m.itemId, itemName: m.itemName, size: m.size || '', d: 0 };
    s.d += sign * stockDelta(m); stock.set(k, s);
    if (sign === 1 && m.type === 'nhap_kho' && Number(m.unitCost) > 0) s.lastCost = Number(m.unitCost);
    if (m.driverId && holdDelta(m)) {
      const x = dget(m.driverId, m.driverName);
      const hk = holdKey(m.itemId, m.size);
      x.items[hk] = (x.items[hk] || 0) + sign * holdDelta(m);
      x.labels[hk] = itemLabel(m.itemName, m.size);
      const v = valueDelta(m);
      x.issuedValue += sign * v.issuedValue; x.returnedValue += sign * v.returnedValue; x.refundableHeld += sign * v.refundableHeld;
    }
  }
  for (const p of pays) {
    const x = dget(p.driverId, p.driverName);
    const d = payDelta(p);
    x.depositPaid += sign * d.depositPaid; x.depositRefunded += sign * d.depositRefunded; x.purchased += sign * d.purchased;
  }
  for (const [k, s] of stock) {
    if (!s.d && !s.lastCost) continue;
    b.set(doc(db, UCOL.stock, k), { id: k, itemId: s.itemId, itemName: s.itemName, size: s.size, qty: increment(s.d), ...(s.lastCost ? { lastCost: s.lastCost } : {}), updatedAt: t }, { merge: true });
  }
  for (const [id, x] of drv) {
    const items: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x.items)) if (v) items[k] = increment(v);
    b.set(doc(db, UCOL.summary, id), {
      id, driverId: id, ...(x.driverName ? { driverName: x.driverName } : {}), updatedAt: t,
      ...(Object.keys(items).length ? { items, labels: x.labels } : {}),
      ...(x.depositPaid ? { depositPaid: increment(x.depositPaid) } : {}),
      ...(x.depositRefunded ? { depositRefunded: increment(x.depositRefunded) } : {}),
      ...(x.purchased ? { purchased: increment(x.purchased) } : {}),
      ...(x.issuedValue ? { issuedValue: increment(x.issuedValue) } : {}),
      ...(x.returnedValue ? { returnedValue: increment(x.returnedValue) } : {}),
      ...(x.refundableHeld ? { refundableHeld: increment(x.refundableHeld) } : {}),
    }, { merge: true });
  }
}

/**
 * Ghi 1 lần (cùng 1 lô, hoặc thành công hết hoặc không ghi gì): các phiếu kho, khoản thu (nếu có) và ảnh chứng từ.
 */
export async function recordUniform(me: Me, input: { moves?: NewMove[]; payment?: NewPayment | null; proofDataUrl?: string | null }) {
  const t = nowIso();
  const b = writeBatch(db);
  const moves: StockMove[] = (input.moves || []).filter(m => Number(m.qty) > 0).map(m => ({ ...m, qty: Math.abs(Number(m.qty)), id: newId(UCOL.moves), createdAt: t, createdBy: me.name }));
  let payment: UniformPayment | null = null;
  if (input.payment && Number(input.payment.amount) > 0) {
    payment = { ...input.payment, amount: Math.abs(Number(input.payment.amount)), id: newId(UCOL.payments), hasProof: !!input.proofDataUrl, createdAt: t, createdBy: me.name };
    if (input.proofDataUrl) b.set(doc(db, UCOL.proofs, payment.id), { paymentId: payment.id, dataUrl: input.proofDataUrl, createdAt: t, createdBy: me.name });
    b.set(doc(db, UCOL.payments, payment.id), payment);
  }
  for (const m of moves) b.set(doc(db, UCOL.moves, m.id), payment && m.driverId === payment.driverId ? { ...m, paymentId: payment.id } : m);
  applyTotals(b, moves, payment ? [payment] : [], 1);
  if (!moves.length && !payment) throw new Error('Chưa có gì để lưu.');
  await b.commit();
  const parts = [
    ...moves.map(m => `${MOVE_LABEL[m.type]} ${m.qty} ${itemLabel(m.itemName, m.size)}${m.driverName ? ' – ' + m.driverName : ''}`),
    ...(payment ? [`${PAY_KIND_LABEL[payment.kind]} ${money(payment.amount)} – ${payment.driverName}`] : []),
  ];
  await audit(me, 'UNIFORM_RECORD', parts.join('; '), payment?.driverName || moves[0]?.driverName);
  return { moves, payment };
}

/** Chỉ Quản trị: đánh dấu xoá (không xoá hẳn), trả lại số tồn / cọc như trước. */
export async function softDeleteMove(me: Me, m: StockMove, reason: string) {
  if (me.role !== 'admin') throw new Error('Chỉ Quản trị được xoá.');
  if (m.deleted) return;
  // Đọc lại trong giao dịch: 2 người cùng bấm xoá (hoặc bấm 2 lần) cũng chỉ trừ 1 lần.
  const done = await runTransaction(db, async tx => {
    const ref = doc(db, UCOL.moves, m.id);
    const cur = await tx.get(ref);
    if (!cur.exists() || cur.data().deleted) return false;
    const live = { ...(cur.data() as StockMove), id: m.id };
    tx.update(ref, { deleted: true, deletedAt: nowIso(), deletedBy: me.name, deletedReason: reason });
    applyTotals(tx, [live], [], -1);
    return true;
  });
  if (!done) return;
  await audit(me, 'UNIFORM_MOVE_DELETE', `Xoá phiếu ${MOVE_LABEL[m.type]} ${m.qty} ${itemLabel(m.itemName, m.size)}${m.driverName ? ' – ' + m.driverName : ''}. Lý do: ${reason}`, m.driverName);
}
export async function softDeletePayment(me: Me, p: UniformPayment, reason: string) {
  if (me.role !== 'admin') throw new Error('Chỉ Quản trị được xoá.');
  if (p.deleted) return;
  const done = await runTransaction(db, async tx => {
    const ref = doc(db, UCOL.payments, p.id);
    const cur = await tx.get(ref);
    if (!cur.exists() || cur.data().deleted) return false;
    const live = { ...(cur.data() as UniformPayment), id: p.id };
    tx.update(ref, { deleted: true, deletedAt: nowIso(), deletedBy: me.name, deletedReason: reason });
    applyTotals(tx, [], [live], -1);
    return true;
  });
  if (!done) return;
  await audit(me, 'UNIFORM_PAYMENT_DELETE', `Xoá khoản ${PAY_KIND_LABEL[p.kind]} ${money(p.amount)} – ${p.driverName}. Lý do: ${reason}`, p.driverName);
}
