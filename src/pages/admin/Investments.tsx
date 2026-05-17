import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createInvestment,
  getInvestments,
  recordInvestmentReturn,
  type CreateInvestmentInput,
  type Investment,
  type InvestmentReturnInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

export function Investments() {
  const { user } = useAuth();
  const [showCreate, setShowCreate] = useState(false);
  const [returnFor, setReturnFor] = useState<Investment | null>(null);

  const list = useQuery({
    queryKey: ['investments'],
    queryFn: () => getInvestments(),
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Investments</h1>
          <p className="text-sm text-gray-500 mt-1">
            {list.data?.length ?? 0} investment{(list.data?.length ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <i className="fas fa-plus mr-2" aria-hidden /> New investment
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No investments recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3 text-right">Invested</th>
                  <th className="py-2 px-3 text-right">Expected</th>
                  <th className="py-2 px-3">Started</th>
                  <th className="py-2 px-3">Maturity</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((inv) => (
                  <tr key={inv.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 capitalize">{inv.type}</td>
                    <td className="py-2 px-3">{inv.description}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(inv.invested_amount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {inv.expected_return != null ? formatCurrency(inv.expected_return) : '—'}
                    </td>
                    <td className="py-2 px-3">{safeFormatDate(inv.start_date)}</td>
                    <td className="py-2 px-3">{safeFormatDate(inv.maturity_date)}</td>
                    <td className="py-2 px-3 capitalize">{inv.status}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        onClick={() => setReturnFor(inv)}
                        className="text-[#1e5a48] hover:underline"
                      >
                        Record return
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <CreateModal onClose={() => setShowCreate(false)} performedBy={user?.id} />
      )}
      {returnFor && (
        <ReturnModal
          inv={returnFor}
          onClose={() => setReturnFor(null)}
          performedBy={user?.id}
        />
      )}
    </div>
  );
}

function CreateModal({ onClose, performedBy }: { onClose: () => void; performedBy?: number }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState('fixed_deposit');
  const [description, setDescription] = useState('');
  const [invested, setInvested] = useState('');
  const [expected, setExpected] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [maturityDate, setMaturityDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (data: CreateInvestmentInput) => createInvestment(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['investments'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!description.trim()) return setError('Description required.');
    if (parseFloat(invested) <= 0) return setError('Invested amount must be positive.');
    mut.mutate({
      type: kind,
      description: description.trim(),
      invested_amount: parseFloat(invested),
      expected_return: expected ? parseFloat(expected) : null,
      start_date: startDate,
      maturity_date: maturityDate || null,
      notes: notes.trim() || null,
      performed_by: performedBy,
    });
  };

  return (
    <Modal title="New investment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Type *</Label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="fixed_deposit">Fixed Deposit</option>
              <option value="recurring_deposit">Recurring Deposit</option>
              <option value="mutual_fund">Mutual Fund</option>
              <option value="bond">Bond</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Description *</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Invested amount *</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={invested}
              onChange={(e) => setInvested(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Expected return</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Start date *</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Maturity date</Label>
            <Input
              type="date"
              value={maturityDate}
              onChange={(e) => setMaturityDate(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Notes</Label>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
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
            {mut.isPending ? 'Creating…' : 'Create'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReturnModal({
  inv,
  onClose,
  performedBy,
}: {
  inv: Investment;
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const [returnDate, setReturnDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (input: InvestmentReturnInput) => recordInvestmentReturn(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['investments'] });
      qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (parseFloat(amount) <= 0) return setError('Amount must be positive.');
    mut.mutate({
      investment_id: inv.id,
      return_date: returnDate,
      amount: parseFloat(amount),
      notes: notes.trim() || null,
      recorded_by: performedBy,
    });
  };

  return (
    <Modal title={`Return on ${inv.description}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Date *</Label>
            <Input
              type="date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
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
        </div>
        <div className="space-y-1.5">
          <Label>Notes</Label>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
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
            {mut.isPending ? 'Recording…' : 'Record return'}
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

export default Investments;
