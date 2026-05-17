import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createExpense,
  createExpenseCategory,
  getAccounts,
  getExpenseCategories,
  getExpenses,
  type CreateExpenseInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
function startOfMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function Expenses() {
  const { user } = useAuth();
  const [fromDate, setFromDate] = useState(startOfMonth());
  const [toDate, setToDate] = useState(today());
  const [categoryId, setCategoryId] = useState<number | undefined>(undefined);
  const [showAdd, setShowAdd] = useState(false);

  const list = useQuery({
    queryKey: ['expenses', fromDate, toDate, categoryId],
    queryFn: () => getExpenses(fromDate, toDate, categoryId),
  });

  const cats = useQuery({ queryKey: ['expense-categories'], queryFn: getExpenseCategories });

  const total = useMemo(
    () => (list.data ?? []).reduce((s, e) => s + e.amount, 0),
    [list.data],
  );

  const categoryName = (id: number) =>
    (cats.data ?? []).find((c) => c.id === id)?.name ?? `#${id}`;

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Expenses</h1>
          <p className="text-sm text-gray-500 mt-1">
            {list.data?.length ?? 0} entries · {formatCurrency(total)} total
          </p>
        </div>
        <Button onClick={() => setShowAdd(true)}>
          <i className="fas fa-plus mr-2" aria-hidden /> New expense
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        <div className="flex gap-3 flex-wrap items-end mb-4">
          <div className="space-y-1.5">
            <Label>From</Label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>To</Label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Category</Label>
            <select
              value={categoryId ?? ''}
              onChange={(e) =>
                setCategoryId(e.target.value === '' ? undefined : Number(e.target.value))
              }
              className="h-10 rounded-md border border-input bg-background px-3 text-sm min-w-[180px]"
            >
              <option value="">All categories</option>
              {(cats.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No expenses in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3">Receipt</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((e) => (
                  <tr key={e.id} className="border-b border-gray-100">
                    <td className="py-2 px-3">{safeFormatDate(e.expense_date)}</td>
                    <td className="py-2 px-3">{categoryName(e.category_id)}</td>
                    <td className="py-2 px-3">{e.description ?? '—'}</td>
                    <td className="py-2 px-3 text-xs font-mono">{e.receipt_no ?? '—'}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-red-700">
                      {formatCurrency(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAdd && <AddExpenseModal onClose={() => setShowAdd(false)} performedBy={user?.id} />}
    </div>
  );
}

function AddExpenseModal({
  onClose,
  performedBy,
}: {
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ['expense-categories'], queryFn: getExpenseCategories });
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: getAccounts });

  const [expenseDate, setExpenseDate] = useState(today());
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [paidFrom, setPaidFrom] = useState<number | ''>('');
  const [description, setDescription] = useState('');
  const [receiptNo, setReceiptNo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [newCategory, setNewCategory] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);

  const createMut = useMutation({
    mutationFn: (data: CreateExpenseInput) => createExpense(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['cashbook'] });
      qc.invalidateQueries({ queryKey: ['account-balance'] });
      qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const newCatMut = useMutation({
    mutationFn: (name: string) => createExpenseCategory(name),
    onSuccess: (cat) => {
      qc.invalidateQueries({ queryKey: ['expense-categories'] });
      setCategoryId(cat.id);
      setShowNewCat(false);
      setNewCategory('');
    },
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!categoryId) return setError('Pick a category.');
    if (!paidFrom) return setError('Pick the paying account.');
    if (parseFloat(amount) <= 0) return setError('Amount must be positive.');
    createMut.mutate({
      expense_date: expenseDate,
      category_id: Number(categoryId),
      amount: parseFloat(amount),
      paid_from: Number(paidFrom),
      description: description.trim() || null,
      receipt_no: receiptNo.trim() || null,
      recorded_by: performedBy,
    });
  };

  return (
    <Modal title="New expense" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Date *</Label>
            <Input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Amount *</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Category *</Label>
            <div className="flex gap-2">
              <select
                value={categoryId}
                onChange={(e) =>
                  setCategoryId(e.target.value === '' ? '' : Number(e.target.value))
                }
                className="flex-1 h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— Select —</option>
                {(cats.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowNewCat((v) => !v)}
              >
                +
              </Button>
            </div>
            {showNewCat && (
              <div className="flex gap-2 mt-2">
                <Input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="New category name"
                />
                <Button
                  type="button"
                  onClick={() => newCatMut.mutate(newCategory.trim())}
                  disabled={!newCategory.trim() || newCatMut.isPending}
                >
                  Add
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Paid from *</Label>
            <select
              value={paidFrom}
              onChange={(e) => setPaidFrom(e.target.value === '' ? '' : Number(e.target.value))}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">— Select —</option>
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Receipt no</Label>
            <Input value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} />
          </div>
        </div>
        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={createMut.isPending}>
            {createMut.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Spinner() {
  return (
    <div className="py-12 text-center text-gray-400">
      <i className="fas fa-spinner fa-spin text-2xl" aria-hidden />
    </div>
  );
}

export default Expenses;
