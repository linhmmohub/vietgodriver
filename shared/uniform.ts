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
  /** Tiền cọc mặc định / 1 cái */
  deposit: number;
  /** Giá bán đứt / 1 cái (nếu có) */
  price: number;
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

export interface StockRow { id: string; itemId: string; itemName: string; size: string; qty: number; updatedAt?: string }
export interface DriverSummary {
  id: string; // = driverId
  driverId: string;
  driverName?: string;
  depositPaid?: number;
  depositRefunded?: number;
  purchased?: number;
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
export const depositHeld = (s?: Partial<DriverSummary> | null) => (s?.depositPaid || 0) - (s?.depositRefunded || 0);

/** Tính lại từ lịch sử (dùng để kiểm tra / đối chiếu bảng tổng). */
export function rebuild(moves: StockMove[], payments: UniformPayment[]) {
  const stock = new Map<string, number>();
  const hold = new Map<string, Map<string, number>>();
  const money = new Map<string, { depositPaid: number; depositRefunded: number; purchased: number }>();
  for (const m of moves) {
    if (m.deleted) continue;
    const k = holdKey(m.itemId, m.size);
    stock.set(k, (stock.get(k) || 0) + stockDelta(m));
    if (m.driverId) {
      const h = hold.get(m.driverId) || new Map<string, number>();
      h.set(k, (h.get(k) || 0) + holdDelta(m));
      hold.set(m.driverId, h);
    }
  }
  for (const p of payments) {
    if (p.deleted) continue;
    const t = money.get(p.driverId) || { depositPaid: 0, depositRefunded: 0, purchased: 0 };
    const d = payDelta(p);
    t.depositPaid += d.depositPaid; t.depositRefunded += d.depositRefunded; t.purchased += d.purchased;
    money.set(p.driverId, t);
  }
  return { stock, hold, money };
}

export const DEFAULT_ITEMS: Omit<UniformItem, 'id'>[] = [
  { name: 'Áo khoác', sizes: ['M', 'L', 'XL', 'XXL', '3XL'], deposit: 0, price: 0, lowStock: 5, active: true },
  { name: 'Áo phông', sizes: ['M', 'L', 'XL', 'XXL', '3XL'], deposit: 0, price: 0, lowStock: 5, active: true },
  { name: 'Mũ bảo hiểm', sizes: [], deposit: 0, price: 0, lowStock: 3, active: true },
  { name: 'Thùng giữ nhiệt', sizes: [], deposit: 0, price: 0, lowStock: 3, active: true },
  { name: 'Áo mưa', sizes: [], deposit: 0, price: 0, lowStock: 3, active: true },
];

/** Xuất CSV mở được bằng Excel (có BOM, dấu phẩy, bọc ngoặc kép). */
export function toCsv(header: string[], rows: (string | number | undefined | null)[][]) {
  const esc = (v: unknown) => {
    if (typeof v === 'number') return String(v);
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [header, ...rows].map(r => r.map(esc).join(',')).join('\r\n');
}
