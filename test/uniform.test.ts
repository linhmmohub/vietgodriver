import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stockDelta, holdDelta, payDelta, rebuild, holdKey, toCsv, balanceOf, priceOf, valueDelta, type StockMove, type UniformPayment } from '../shared/uniform';

const mv = (p: Partial<StockMove>): StockMove => ({ id: Math.random().toString(), type: 'nhap_kho', date: '2026-12-16', itemId: 'ao', itemName: 'Áo phông', size: 'L', qty: 1, createdAt: '', createdBy: 't', ...p });
const pay = (p: Partial<UniformPayment>): UniformPayment => ({ id: Math.random().toString(), driverId: 'd1', driverName: 'A', date: '2026-12-16', time: '08:00', amount: 0, kind: 'coc', method: 'tien_mat', collector: 'x', hasProof: false, createdAt: '', createdBy: 't', ...p });

test('tồn kho: nhập, cấp, thu hồi (còn dùng / hỏng), huỷ', () => {
  assert.equal(stockDelta(mv({ type: 'nhap_kho', qty: 10 })), 10);
  assert.equal(stockDelta(mv({ type: 'xuat_cho_tai_xe', qty: 3 })), -3);
  assert.equal(stockDelta(mv({ type: 'thu_hoi', qty: 2 })), 2);
  assert.equal(stockDelta(mv({ type: 'thu_hoi', qty: 2, restock: false })), 0);
  assert.equal(stockDelta(mv({ type: 'hong_mat', qty: 1 })), -1);
  assert.equal(holdDelta(mv({ type: 'xuat_cho_tai_xe', qty: 3 })), 3);
  assert.equal(holdDelta(mv({ type: 'thu_hoi', qty: 1, restock: false })), -1);
  assert.equal(holdDelta(mv({ type: 'nhap_kho', qty: 5 })), 0);
});

test('tính lại từ lịch sử, bỏ phiếu đã xoá', () => {
  const moves = [
    mv({ type: 'nhap_kho', qty: 20 }), mv({ type: 'xuat_cho_tai_xe', qty: 2, driverId: 'd1' }),
    mv({ type: 'xuat_cho_tai_xe', qty: 5, driverId: 'd2', deleted: true }), mv({ type: 'thu_hoi', qty: 1, driverId: 'd1', restock: false }),
    mv({ type: 'nhap_kho', itemId: 'thung', itemName: 'Thùng', size: '', qty: 4 }),
  ];
  const r = rebuild(moves, [pay({ amount: 300000 }), pay({ kind: 'hoan_coc', amount: 100000 }), pay({ amount: 999, deleted: true }), pay({ kind: 'mua_dut', amount: 50000 })]);
  assert.equal(r.stock.get(holdKey('ao', 'L')), 18);
  assert.equal(r.stock.get(holdKey('thung', '')), 4);
  assert.equal(r.hold.get('d1')!.get(holdKey('ao', 'L')), 1);
  assert.equal(r.hold.get('d2'), undefined);
  const m1 = r.money.get('d1')!;
  assert.deepEqual([m1.depositPaid, m1.depositRefunded, m1.purchased], [300000, 100000, 50000]);
  assert.deepEqual(payDelta({ kind: 'hoan_coc', amount: -5 }), { depositPaid: 0, depositRefunded: 5, purchased: 0 });
});

test('mã size không phân biệt hoa thường / khoảng trắng', () => {
  assert.equal(holdKey('ao', ' xl '), holdKey('ao', 'XL'));
  assert.equal(holdKey('thung', ''), 'thung__NA');
});

test('CSV: có BOM, bọc dấu phẩy, chặn công thức Excel', () => {
  const s = toCsv(['a', 'b'], [['x,y', '=SUM(1)'], [-5, 'ok']]);
  assert.ok(s.startsWith('﻿'));
  assert.ok(s.includes('"x,y"'));
  assert.ok(s.includes(`"'=SUM(1)"`));
  assert.ok(s.endsWith('-5,ok'));
});

test('giá cấp: giá riêng theo size, chưa có giá = 0', () => {
  const it = { issuePrice: 120000, sizePrices: { XXL: 140000 } };
  assert.equal(priceOf(it, 'L'), 120000);
  assert.equal(priceOf(it, 'xxl'), 140000);
  assert.equal(priceOf({ issuePrice: 0 }, 'L'), 0);
});

test('tiền đồ: cấp theo giá cấp, trả đồ hoàn tiền mới được trừ, còn phải nộp', () => {
  assert.deepEqual(valueDelta(mv({ type: 'xuat_cho_tai_xe', qty: 2, unitPrice: 120000, refundable: true })), { issuedValue: 240000, returnedValue: 0, refundableHeld: 240000 });
  assert.deepEqual(valueDelta(mv({ type: 'thu_hoi', qty: 1, unitPrice: 120000, refundable: false })), { issuedValue: 0, returnedValue: 0, refundableHeld: 0 });
  const r = rebuild([
    mv({ type: 'xuat_cho_tai_xe', qty: 2, unitPrice: 120000, refundable: true, driverId: 'd1' }),
    mv({ type: 'xuat_cho_tai_xe', itemId: 'mua', itemName: 'Áo mưa', size: '', qty: 1, unitPrice: 80000, refundable: false, driverId: 'd1' }),
    mv({ type: 'thu_hoi', qty: 1, unitPrice: 120000, refundable: true, driverId: 'd1', restock: true }),
  ], [pay({ amount: 200000 }), pay({ kind: 'hoan_coc', amount: 0 })]);
  const b = balanceOf(r.money.get('d1'));
  assert.equal(b.issued, 320000);
  assert.equal(b.returned, 120000);
  assert.equal(b.paid, 200000);
  assert.equal(b.owed, 0);
  assert.equal(b.held, 120000);
  assert.equal(balanceOf({ issuedValue: 100000, depositPaid: 300000 }).owed, -200000);
});
