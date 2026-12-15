import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useExpenses, saveExpense, deleteExpense } from '../lib/data';
import { useSession } from '../lib/session';
import { Card, PageHeader, Btn, Modal, Field, Input, Select, Empty, money, dateVN, Stat, ErrorBox } from '../components/ui';
import type { Expense } from '../../shared/model';

const CATS: Record<string, string> = {
  buy_uniform: 'Áo đồng phục', buy_helmet: 'Mũ bảo hiểm', buy_delivery_box: 'Thùng giao hàng', print_logo: 'In ấn logo', refund: 'Hoàn cọc', other: 'Khác',
};

export default function Expenses() {
  const { me } = useSession();
  const { rows } = useExpenses();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [edit, setEdit] = useState<Partial<Expense> | null>(null);
  const list = useMemo(() => rows.filter(e => !month || (e.date || '').startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)), [rows, month]);
  const total = list.reduce((t, e) => t + (Number(e.amount) || 0), 0);
  const all = rows.reduce((t, e) => t + (Number(e.amount) || 0), 0);

  return (
    <>
      <PageHeader title="Thu chi" sub="Các khoản chi mua đồng phục, in ấn, hoàn cọc." actions={<Btn onClick={() => setEdit({ date: new Date().toISOString().slice(0, 10), category: 'buy_uniform', title: '', amount: 0 })}><Plus size={16} />Thêm khoản chi</Btn>} />
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Stat label={month ? `Chi tháng ${month.split('-').reverse().join('/')}` : 'Chi đã lọc'} value={money(total)} sub={`${list.length} khoản`} />
        <Stat label="Tổng chi từ trước tới nay" value={money(all)} sub={`${rows.length} khoản`} />
      </div>
      <Card className="p-3 mb-3 flex items-center gap-2"><span className="text-sm text-slate-600">Tháng</span><Input type="month" value={month} onChange={e => setMonth(e.target.value)} className="w-44" /><Btn variant="ghost" onClick={() => setMonth('')}>Xem tất cả</Btn></Card>
      <Card className="overflow-hidden">
        {list.length === 0 ? <Empty>Chưa có khoản chi.</Empty> : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 text-left"><tr><th className="px-4 py-2.5 font-medium">Ngày</th><th className="px-3 font-medium">Nội dung</th><th className="px-3 font-medium hidden sm:table-cell">Loại</th><th className="px-3 font-medium text-right">Số tiền</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{list.map(e => (
              <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setEdit(e)}>
                <td className="px-4 py-2.5 num text-slate-500">{dateVN(e.date)}</td><td className="px-3">{e.title}<div className="text-xs text-slate-400">{e.recipient}</div></td>
                <td className="px-3 hidden sm:table-cell text-slate-500">{CATS[e.category] || e.category}</td><td className="px-3 text-right num font-medium whitespace-nowrap">{money(e.amount)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      {edit && <ExpenseModal e={edit} onClose={() => setEdit(null)} onSave={async x => { await saveExpense(me!, x); setEdit(null); }}
        onDelete={me!.role === 'admin' && edit.id ? async () => { if (confirm('Xoá khoản chi này?')) { await deleteExpense(me!, edit as Expense); setEdit(null); } } : undefined} />}
    </>
  );
}

function ExpenseModal({ e, onClose, onSave, onDelete }: { e: Partial<Expense>; onClose(): void; onSave(x: Partial<Expense>): Promise<void>; onDelete?: () => void }) {
  const [f, setF] = useState(e);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof Expense, v: unknown) => setF(x => ({ ...x, [k]: v }));
  async function save() {
    if (!f.title?.trim() || !(Number(f.amount) > 0)) return setErr('Nhập nội dung và số tiền.');
    try { await onSave(f); } catch (x: any) { setErr(x.message); }
  }
  return (
    <Modal title={e.id ? 'Sửa khoản chi' : 'Thêm khoản chi'} onClose={onClose}
      footer={<>{onDelete && <Btn variant="ghost" className="mr-auto text-rose-600" onClick={onDelete}><Trash2 size={14} />Xoá</Btn>}<Btn variant="ghost" onClick={onClose}>Huỷ</Btn><Btn onClick={save}>Lưu</Btn></>}>
      <ErrorBox error={err} />
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><Field label="Nội dung"><Input value={f.title || ''} onChange={x => set('title', x.target.value)} /></Field></div>
        <Field label="Số tiền (đ)"><Input inputMode="numeric" value={(Number(f.amount) || 0).toLocaleString('vi-VN')} onChange={x => set('amount', Number(x.target.value.replace(/\D/g, '')) || 0)} /></Field>
        <Field label="Ngày"><Input type="date" value={f.date || ''} onChange={x => set('date', x.target.value)} /></Field>
        <Field label="Loại"><Select value={f.category || 'other'} onChange={x => set('category', x.target.value)}>{Object.entries({ ...CATS, ...(f.category && !CATS[f.category] ? { [f.category]: f.category } : {}) }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Người nhận / nơi mua"><Input value={f.recipient || ''} onChange={x => set('recipient', x.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Ghi chú"><Input value={f.internalNote || ''} onChange={x => set('internalNote', x.target.value)} /></Field></div>
      </div>
    </Modal>
  );
}
