import { useMemo } from 'react';
import { useDrivers, useExpenses } from '../lib/data';
import { Card, PageHeader, Stat, Empty, money, Tag } from '../components/ui';
import { isActiveDriver, type Driver } from '../../shared/model';

export default function Uniform() {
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
      <PageHeader title="Đồng phục & tiền cọc" sub="Tổng hợp từ hồ sơ tài xế. Sửa số lượng, cọc trong hồ sơ từng người." />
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
