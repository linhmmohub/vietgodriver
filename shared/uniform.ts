/**
 * Kho đồng phục & tiền cọc: danh mục, nhập/xuất kho, thu tiền.
 * Số tồn kho và số đồ / tiền cọc từng tài xế được cộng dồn sẵn vào 2 bảng tổng
 * (uniform_stock, uniform_driver_summary) để màn hình không phải đọc lại toàn bộ lịch sử.
 */
export const UCOL = {
  items: 'uniform_items',
  moves: 'uniform_stock_moves',
  payments: 'uniform_payments',
  proofs: 'uniform_proofs',
  stock: 'uniform_stock',
  summary: 'uniform_driver_summary',
} as const;

export interface UniformItem {
  id: string;
  name: string;
  /** Các size (áo). Bỏ trống nếu không có size (thùng, mũ...). */
  sizes: string[];
  /** Giá cấp cho tài xế / 1 cái (bắt buộc trước khi cấp). Khác giá nhập. */
  issuePrice: number;
  /** Giá cấp riêng theo size (nếu khác giá chung) */
  sizePrices?: Record<string, number>;
  /** Tài xế trả đồ thì hoàn lại tiền (tiền cọc). Tắt = bán đứt, không hoàn. */
  refundable: boolean;
  /** Trường của bản đầu, không còn dùng */
  deposit?: number;
  price?: number;
  /** Cảnh báo khi tồn dưới mức này */
  lowStock: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type MoveType = 'nhap_kho' | 'xuat_cho_tai_xe' | 'thu_hoi' | 'hong_mat';
export const MOVE_LABEL: Record<MoveType, string> = {
  nhap_kho: 'Nhập kho',
  xuat_cho_tai_xe: 'Cấp cho tài xế',
  thu_hoi: 'Thu hồi từ tài xế',
  hong_mat: 'Hỏng / mất (xuất huỷ)',
};

export interface StockMove {
  id: string;
  type: MoveType;
  date: string; // YYYY-MM-DD
  itemId: string;
  itemName: string;
  size: string; // '' nếu không có size
  qty: number; // luôn > 0
  unitCost?: number; // nhập kho: đơn giá nhập
  /** cấp / thu hồi: giá cấp cho tài xế lúc ghi phiếu */
  unitPrice?: number;
  /** cấp / thu hồi: đồ loại hoàn tiền khi trả */
  refundable?: boolean;
  supplier?: string;
  driverId?: string;
  driverName?: string;
  driverCode?: string;
  /** thu_hoi: còn dùng được thì nhập lại kho */
  restock?: boolean;
  paymentId?: string;
  note?: string;
  createdAt: string;
  createdBy: string;
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deletedReason?: string;
}

export type PayKind = 'coc' | 'mua_dut' | 'hoan_coc';
export const PAY_KIND_LABEL: Record<PayKind, string> = { coc: 'Nộp cọc', mua_dut: 'Mua đứt', hoan_coc: 'Hoàn cọc' };
export type PayMethod = 'tien_mat' | 'chuyen_khoan';
export const PAY_METHOD_LABEL: Record<PayMethod, string> = { tien_mat: 'Tiền mặt', chuyen_khoan: 'Chuyển khoản' };

export interface UniformPayment {
  id: string;
  driverId: string;
  driverName: string;
  driverCode?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  amount: number; // luôn > 0; hoàn cọc cũng ghi số dương
  kind: PayKind;
  method: PayMethod;
  collector: string; // người thu / người trả
  note?: string;
  hasProof: boolean;
  createdAt: string;
  createdBy: string;
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deletedReason?: string;
}

export interface StockRow { id: string; itemId: string; itemName: string; size: string; qty: number; lastCost?: number; updatedAt?: string }
export interface DriverSummary {
  id: string; // = driverId
  driverId: string;
  driverName?: string;
  /** Tiền tài xế nộp (loại "Nộp cọc") */
  depositPaid?: number;
  /** Tiền hoàn lại cho tài xế */
  depositRefunded?: number;
  /** Tiền tài xế nộp (loại "Mua đứt") */
  purchased?: number;
  /** Tổng tiền đồ đã cấp theo giá cấp */
  issuedValue?: number;
  /** Tiền đồ được trừ khi trả lại (chỉ đồ hoàn tiền) */
  returnedValue?: number;
  /** Tiền đồ hoàn được mà tài xế đang giữ (đồ loại hoàn tiền) */
  refundableHeld?: number;
  /** key = holdKey(itemId, size) -> số đang giữ */
  items?: Record<string, number>;
  /** key -> tên hiển thị "Áo phông (L)" */
  labels?: Record<string, string>;
  updatedAt?: string;
}

export const sizeKey = (size?: string) => (size || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'NA';
export const holdKey = (itemId: string, size?: string) => `${itemId}__${sizeKey(size)}`;
export const stockDocId = holdKey;
export const itemLabel = (name: string, size?: string) => (size ? `${name} (${size})` : name);

/** Tồn kho thay đổi bao nhiêu khi ghi 1 phiếu (âm = giảm). */
export function stockDelta(m: Pick<StockMove, 'type' | 'qty' | 'restock'>): number {
  const q = Math.abs(Number(m.qty) || 0);
  switch (m.type) {
    case 'nhap_kho': return q;
    case 'xuat_cho_tai_xe': return -q;
    case 'thu_hoi': return m.restock === false ? 0 : q;
    case 'hong_mat': return -q;
  }
}
/** Số đồ tài xế đang giữ thay đổi bao nhiêu. */
export function holdDelta(m: Pick<StockMove, 'type' | 'qty'>): number {
  const q = Math.abs(Number(m.qty) || 0);
  return m.type === 'xuat_cho_tai_xe' ? q : m.type === 'thu_hoi' ? -q : 0;
}
/** Tiền cọc / mua đứt thay đổi bao nhiêu. */
export function payDelta(p: Pick<UniformPayment, 'kind' | 'amount'>) {
  const a = Math.abs(Number(p.amount) || 0);
  return { depositPaid: p.kind === 'coc' ? a : 0, depositRefunded: p.kind === 'hoan_coc' ? a : 0, purchased: p.kind === 'mua_dut' ? a : 0 };
}

/** Giá cấp của 1 cái theo size (0 = chưa đặt giá). */
export const priceOf = (it: Pick<UniformItem, 'issuePrice' | 'sizePrices'> | undefined, size?: string) =>
  !it ? 0 : Number((size && it.sizePrices?.[size.trim().toUpperCase()]) || it.issuePrice || 0);
export const hasPrice = (it: UniformItem | undefined, size?: string) => priceOf(it, size) > 0;
/** Tiền đồ / số tiền tài xế thay đổi khi ghi 1 phiếu cấp / thu hồi. */
export function valueDelta(m: Pick<StockMove, 'type' | 'qty' | 'unitPrice' | 'refundable'>) {
  const v = Math.abs(Number(m.qty) || 0) * (Number(m.unitPrice) || 0);
  if (m.type === 'xuat_cho_tai_xe') return { issuedValue: v, returnedValue: 0, refundableHeld: m.refundable ? v : 0 };
  if (m.type === 'thu_hoi' && m.refundable) return { issuedValue: 0, returnedValue: v, refundableHeld: -v };
  return { issuedValue: 0, returnedValue: 0, refundableHeld: 0 };
}
/** Tổng tài xế đã nộp, đã được hoàn, và còn phải nộp (âm = công ty phải hoàn lại cho tài xế). */
export function balanceOf(s?: Partial<DriverSummary> | null) {
  const paid = (s?.depositPaid || 0) + (s?.purchased || 0);
  const refunded = s?.depositRefunded || 0;
  const issued = s?.issuedValue || 0;
  const returned = s?.returnedValue || 0;
  return { issued, returned, paid, refunded, owed: issued - returned - paid + refunded, held: s?.refundableHeld || 0 };
}

/** Tính lại từ lịch sử (dùng để kiểm tra / đối chiếu bảng tổng). */
export function rebuild(moves: StockMove[], payments: UniformPayment[]) {
  const stock = new Map<string, number>();
  const hold = new Map<string, Map<string, number>>();
  const money = new Map<string, { depositPaid: number; depositRefunded: number; purchased: number; issuedValue: number; returnedValue: number; refundableHeld: number }>();
  const mget = (id: string) => { let t = money.get(id); if (!t) { t = { depositPaid: 0, depositRefunded: 0, purchased: 0, issuedValue: 0, returnedValue: 0, refundableHeld: 0 }; money.set(id, t); } return t; };
  for (const m of moves) {
    if (m.deleted) continue;
    const k = holdKey(m.itemId, m.size);
    stock.set(k, (stock.get(k) || 0) + stockDelta(m));
    if (m.driverId) {
      const h = hold.get(m.driverId) || new Map<string, number>();
      h.set(k, (h.get(k) || 0) + holdDelta(m));
      hold.set(m.driverId, h);
      const v = valueDelta(m);
      if (v.issuedValue || v.returnedValue || v.refundableHeld) { const t = mget(m.driverId); t.issuedValue += v.issuedValue; t.returnedValue += v.returnedValue; t.refundableHeld += v.refundableHeld; }
    }
  }
  for (const p of payments) {
    if (p.deleted) continue;
    const t = mget(p.driverId);
    const d = payDelta(p);
    t.depositPaid += d.depositPaid; t.depositRefunded += d.depositRefunded; t.purchased += d.purchased;
  }
  return { stock, hold, money };
}

export const DEFAULT_ITEMS: Omit<UniformItem, 'id'>[] = [
  { name: 'Áo khoác', sizes: ['M', 'L', 'XL', 'XXL', '3XL'], issuePrice: 200000, refundable: true, lowStock: 5, active: true },
  { name: 'Thùng giữ nhiệt', sizes: [], issuePrice: 200000, refundable: true, lowStock: 3, active: true },
  { name: 'Mũ bảo hiểm', sizes: [], issuePrice: 100000, refundable: true, lowStock: 3, active: true },
  { name: 'Áo chile', sizes: ['M', 'L', 'XL', 'XXL', '3XL'], issuePrice: 130000, refundable: true, lowStock: 5, active: true },
];
/** Bộ đồng phục chuẩn (thay khoản cọc 500.000đ trước đây): áo khoác + thùng + mũ. */
export const STANDARD_KIT = ['Áo khoác', 'Thùng giữ nhiệt', 'Mũ bảo hiểm'];
export const sameName = (a?: string, b?: string) => (a || '').trim().toLowerCase().normalize('NFC') === (b || '').trim().toLowerCase().normalize('NFC');

/** Xuất CSV mở được bằng Excel (có BOM, dấu phẩy, bọc ngoặc kép). */
export function toCsv(header: string[], rows: (string | number | undefined | null)[][]) {
  const esc = (v: unknown) => {
    if (typeof v === 'number') return String(v);
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [header, ...rows].map(r => r.map(esc).join(',')).join('\r\n');
}
