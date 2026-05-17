import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createExternalLoan,
  getExternalLoans,
  recordExternalRepayment,
  type CreateExternalLoanInput,
  type ExternalLoan,
  type ExternalRepaymentInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

export function ExternalLoans() {
  const { user } = useAuth();
  const [showCreate, setShowCreate] = useState(false);
  const [repayFor, setRepayFor] = useState<ExternalLoan | null>(null);

  const list = useQuery({
    queryKey: ['external-loans'],
    queryFn: () => getExternalLoans(),
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">External Loans</h1>
          <p className="text-sm text-gray-500 mt-1">
            {list.data?.length ?? 0} loan{(list.data?.length ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <i className="fas fa-plus mr-2" aria-hidden /> New external loan
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No external loans recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Lender</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Rate</th>
                  <th className="py-2 px-3">Start date</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((l) => (
                  <tr key={l.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-medium">{l.lender_name}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(l.amount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {l.interest_rate.toFixed(2)}%
                    </td>
                    <td className="py-2 px-3">{safeFormatDate(l.start_date)}</td>
                    <td className="py-2 px-3 capitalize">{l.status}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        onClick={() => setRepayFor(l)}
                        className="text-[#1e5a48] hover:underline"
                      >
                        Record repayment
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
      {repayFor && (
        <RepayModal
          loan={repayFor}
          onClose={() => setRepayFor(null)}
          performedBy={user?.id}
        />
      )}
    </div>
  );
}

function CreateModal({ onClose, performedBy }: { onClose: () => void; performedBy?: number }) {
  const qc = useQueryClient();
  const [lender, setLender] = useState('');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('12');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (data: CreateExternalLoanInput) => createExternalLoan(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['external-loans'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!lender.trim()) return setError('Lender name is required.');
    if (parseFloat(amount) <= 0) return setError('Amount must be positive.');
    mut.mutate({
      lender_name: lender.trim(),
      amount: parseFloat(amount),
      interest_rate: parseFloat(rate),
      start_date: startDate,
      notes: notes.trim() || null,
      performed_by: performedBy,
    });
  };

  return (
    <Modal title="New external loan" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <Label>Lender name *</Label>
          <Input value={lender} onChange={(e) => setLender(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
            <Label>Rate % p.a.</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Start date *</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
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

function RepayModal({
  loan,
  onClose,
  performedBy,
}: {
  loan: ExternalLoan;
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const [repayDate, setRepayDate] = useState(new Date().toISOString().slice(0, 10));
  const [principal, setPrincipal] = useState('');
  const [interest, setInterest] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (input: ExternalRepaymentInput) => recordExternalRepayment(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['external-loans'] });
      qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const p = parseFloat(principal || '0');
    const i = parseFloat(interest || '0');
    if (p + i <= 0) return setError('Enter principal or interest paid.');
    mut.mutate({
      loan_id: loan.id,
      repay_date: repayDate,
      principal_paid: p,
      interest_paid: i,
      notes: notes.trim() || null,
      recorded_by: performedBy,
    });
  };

  return (
    <Modal title={`Repayment to ${loan.lender_name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label>Date *</Label>
            <Input type="date" value={repayDate} onChange={(e) => setRepayDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Principal paid</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Interest paid</Label>
            <Input
              type="number"
              min={0}
              step={0.01}
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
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
            {mut.isPending ? 'Recording…' : 'Record'}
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

export default ExternalLoans;
