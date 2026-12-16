import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stockDelta, holdDelta, payDelta, rebuild, holdKey, toCsv, depositHeld, type StockMove, type UniformPayment } from '../shared/uniform';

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
  assert.deepEqual(r.money.get('d1'), { depositPaid: 300000, depositRefunded: 100000, purchased: 50000 });
  assert.equal(depositHeld(r.money.get('d1')), 200000);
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
