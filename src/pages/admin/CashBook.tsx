import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createAccount,
  getAccountBalance,
  getAccounts,
  getCashbook,
  type CreateAccountInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
function startOfMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function CashBook() {
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: getAccounts });
  const [accountId, setAccountId] = useState<number | undefined>(undefined);
  const [fromDate, setFromDate] = useState(startOfMonth());
  const [toDate, setToDate] = useState(today());
  const [showAdd, setShowAdd] = useState(false);

  const entries = useQuery({
    queryKey: ['cashbook', accountId, fromDate, toDate],
    queryFn: () => getCashbook(accountId, fromDate, toDate),
  });

  const balance = useQuery({
    queryKey: ['account-balance', accountId],
    queryFn: () => (accountId ? getAccountBalance(accountId) : Promise.resolve(0)),
    enabled: !!accountId,
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Cash Book</h1>
          <p className="text-sm text-gray-500 mt-1">
            {accountId
              ? `Balance: ${formatCurrency(balance.data ?? 0)}`
              : 'All accounts'}
          </p>
        </div>
        <Button onClick={() => setShowAdd(true)}>
          <i className="fas fa-plus mr-2" aria-hidden /> Add account
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        <div className="flex gap-3 flex-wrap items-end mb-4">
          <div className="space-y-1.5">
            <Label>Account</Label>
            <select
              value={accountId ?? ''}
              onChange={(e) =>
                setAccountId(e.target.value === '' ? undefined : Number(e.target.value))
              }
              className="h-10 rounded-md border border-input bg-background px-3 text-sm min-w-[200px]"
            >
              <option value="">All accounts</option>
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>From</Label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>To</Label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>

        {entries.isLoading ? (
          <Spinner />
        ) : entries.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (entries.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No entries in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Narration</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3 text-right">Income</th>
                  <th className="py-2 px-3 text-right">Expense</th>
                  {accountId && <th className="py-2 px-3 text-right">Balance</th>}
                </tr>
              </thead>
              <tbody>
                {(entries.data ?? []).map((e) => (
                  <tr key={e.id} className="border-b border-gray-100">
                    <td className="py-2 px-3">{safeFormatDate(e.entry_date)}</td>
                    <td className="py-2 px-3">{e.narration}</td>
                    <td className="py-2 px-3 text-xs text-gray-500">{e.category}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-green-700">
                      {e.type === 'income' ? formatCurrency(e.amount) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-red-700">
                      {e.type === 'expense' ? formatCurrency(e.amount) : '—'}
                    </td>
                    {accountId && (
                      <td className="py-2 px-3 text-right tabular-nums font-medium">
                        {e.running_balance != null ? formatCurrency(e.running_balance) : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAdd && <AddAccountModal onClose={() => setShowAdd(false)} />}
    </div>
  );
}

function AddAccountModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [kind, setKind] = useState('bank');
  const [accountNo, setAccountNo] = useState('');
  const [opening, setOpening] = useState('0');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (data: CreateAccountInput) => createAccount(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Name required.');
    mut.mutate({
      name: name.trim(),
      type: kind,
      account_no: accountNo.trim() || null,
      opening_bal: parseFloat(opening || '0'),
    });
  };

  return (
    <Modal title="Add account" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Type *</Label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Account number</Label>
            <Input value={accountNo} onChange={(e) => setAccountNo(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Opening balance</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={opening}
              onChange={(e) => setOpening(e.target.value)}
            />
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
          <Button type="submit" disabled={mut.isPending}>
            {mut.isPending ? 'Adding…' : 'Add'}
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

export default CashBook;
