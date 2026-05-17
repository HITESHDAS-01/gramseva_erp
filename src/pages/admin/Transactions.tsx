import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  getDefaulters,
  getMembers,
  getSettings,
  getTickSheet,
  getTransactions,
  recordPayment,
  type PaymentInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { calculatePenalty } from '../../lib/loanCalc';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

type Tab = 'list' | 'tick';

export function Transactions() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [month, setMonth] = useState(currentMonth());
  const [tab, setTab] = useState<Tab>('list');
  const [showRecord, setShowRecord] = useState(false);

  const txns = useQuery({
    queryKey: ['transactions', month],
    queryFn: () => getTransactions(month),
  });

  const tick = useQuery({
    queryKey: ['tick-sheet', month],
    queryFn: () => getTickSheet(month),
    enabled: tab === 'tick',
  });

  const defaulters = useQuery({
    queryKey: ['defaulters', month],
    queryFn: () => getDefaulters(month),
  });

  const totals = useMemo(() => {
    const arr = txns.data ?? [];
    const amount = arr.reduce((s, t) => s + t.amount, 0);
    const penalty = arr.reduce((s, t) => s + t.penalty, 0);
    return { count: arr.length, amount, penalty };
  }, [txns.data]);

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Collections</h1>
          <p className="text-sm text-gray-500 mt-1">
            {totals.count} payment{totals.count === 1 ? '' : 's'} ·{' '}
            {formatCurrency(totals.amount)} collected
            {totals.penalty > 0 && <> · {formatCurrency(totals.penalty)} penalty</>}
          </p>
        </div>
        <div className="flex gap-2 items-end">
          <div>
            <Label htmlFor="month-pick">Month</Label>
            <Input
              id="month-pick"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
          <Button onClick={() => setShowRecord(true)}>
            <i className="fas fa-plus mr-2" aria-hidden /> Record payment
          </Button>
        </div>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow">
        <div className="flex border-b border-gray-200">
          <TabBtn active={tab === 'list'} onClick={() => setTab('list')}>
            Transactions
          </TabBtn>
          <TabBtn active={tab === 'tick'} onClick={() => setTab('tick')}>
            Tick sheet
          </TabBtn>
        </div>

        {tab === 'list' && (
          <div className="p-4">
            {txns.isLoading ? (
              <Spinner />
            ) : txns.isError ? (
              <ErrorMsg msg="Failed to load transactions." />
            ) : (txns.data ?? []).length === 0 ? (
              <p className="py-8 text-center text-gray-500">
                No transactions in {month}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                      <th className="py-2 px-3">Receipt</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Member</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3 text-right">Penalty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(txns.data ?? []).map((t) => (
                      <tr key={t.id} className="border-b border-gray-100">
                        <td className="py-2 px-3 font-mono text-xs">{t.receipt_no}</td>
                        <td className="py-2 px-3">{safeFormatDate(t.txn_date)}</td>
                        <td className="py-2 px-3">#{t.member_id}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatCurrency(t.amount)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {t.penalty > 0 ? formatCurrency(t.penalty) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'tick' && (
          <div className="p-4">
            {tick.isLoading ? (
              <Spinner />
            ) : tick.isError ? (
              <ErrorMsg msg="Failed to load tick sheet." />
            ) : (tick.data ?? []).length === 0 ? (
              <p className="py-8 text-center text-gray-500">No active members.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                      <th className="py-2 px-3">Code</th>
                      <th className="py-2 px-3">Name</th>
                      <th className="py-2 px-3 text-right">Expected</th>
                      <th className="py-2 px-3 text-right">Paid</th>
                      <th className="py-2 px-3 text-right">Penalty</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(tick.data ?? []).map((r) => (
                      <tr key={r.member_id} className="border-b border-gray-100">
                        <td className="py-2 px-3 font-mono text-xs">{r.member_code}</td>
                        <td className="py-2 px-3">{r.name}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatCurrency(r.expected)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {r.is_paid ? formatCurrency(r.paid) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {r.penalty > 0 ? formatCurrency(r.penalty) : '—'}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {r.is_paid ? (
                            <span className="text-green-600">
                              <i className="fas fa-check" aria-hidden /> Paid
                            </span>
                          ) : (
                            <span className="text-amber-600">Pending</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-2">
          Defaulters in {month} ({defaulters.data?.length ?? 0})
        </h2>
        {(defaulters.data ?? []).length === 0 ? (
          <p className="text-sm text-gray-500">No defaulters this month.</p>
        ) : (
          <ul className="grid grid-cols-2 md:grid-cols-3 gap-2 text-sm">
            {(defaulters.data ?? []).map((m) => (
              <li key={m.id} className="border border-gray-200 rounded-md px-3 py-2">
                <p className="font-medium">{m.name}</p>
                <p className="text-xs text-gray-500">{m.member_code}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {showRecord && (
        <RecordPaymentModal
          month={month}
          onClose={() => setShowRecord(false)}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ['transactions'] });
            qc.invalidateQueries({ queryKey: ['tick-sheet'] });
            qc.invalidateQueries({ queryKey: ['defaulters'] });
            qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
          }}
          performedBy={user?.id}
        />
      )}
    </div>
  );
}

function RecordPaymentModal({
  month,
  onClose,
  onDone,
  performedBy,
}: {
  month: string;
  onClose: () => void;
  onDone: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const members = useQuery({ queryKey: ['members', '', ''], queryFn: () => getMembers() });
  const settings = useQuery({ queryKey: ['settings'], queryFn: getSettings });

  const [memberId, setMemberId] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [txnDate, setTxnDate] = useState(new Date().toISOString().slice(0, 10));
  const [monthFor, setMonthFor] = useState(month);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Auto-fill expected amount + auto-compute penalty based on settings.
  const selected = useMemo(
    () => (members.data ?? []).find((m) => m.id === memberId),
    [members.data, memberId],
  );

  const penalty = useMemo(() => {
    if (!selected || !amount || !txnDate) return 0;
    const grace = parseInt(settings.data?.grace_period_days ?? '5', 10);
    const pct = parseFloat(settings.data?.penalty_percent ?? '2');
    // Due day = day-of-month of join_date.
    const join = new Date(selected.join_date);
    const dueDay = isNaN(join.getTime()) ? 1 : join.getDate();
    return calculatePenalty(parseFloat(amount), dueDay, new Date(txnDate), grace, pct);
  }, [selected, amount, txnDate, settings.data]);

  const recordMut = useMutation({
    mutationFn: (input: PaymentInput) => recordPayment(input),
    onSuccess: () => {
      qc.invalidateQueries();
      onDone();
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed to record'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!memberId) {
      setError('Pick a member.');
      return;
    }
    if (!amount || parseFloat(amount) <= 0) {
      setError('Amount must be positive.');
      return;
    }
    recordMut.mutate({
      member_id: memberId,
      txn_date: txnDate,
      amount: parseFloat(amount),
      penalty,
      month_for: monthFor,
      notes: notes.trim() || null,
      recorded_by: performedBy,
    });
  };

  return (
    <Modal title="Record payment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <Label>Member *</Label>
          <select
            value={memberId}
            onChange={(e) => {
              const v = e.target.value;
              setMemberId(v === '' ? '' : Number(v));
              const m = (members.data ?? []).find((x) => x.id === Number(v));
              if (m && !amount) setAmount(String(m.fixed_monthly_amount));
            }}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">— Select —</option>
            {(members.data ?? [])
              .filter((m) => m.is_active === 1)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_code} — {m.name}
                </option>
              ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Date *</Label>
            <Input type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>For month (YYYY-MM) *</Label>
            <Input type="month" value={monthFor} onChange={(e) => setMonthFor(e.target.value)} />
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
            <Label>Penalty (auto)</Label>
            <Input value={penalty.toFixed(2)} readOnly className="bg-gray-50" />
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
          <Button type="submit" disabled={recordMut.isPending}>
            {recordMut.isPending ? 'Recording…' : 'Record'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
        active
          ? 'border-[#1e5a48] text-[#1e5a48]'
          : 'border-transparent text-gray-500 hover:text-gray-800'
      }`}
    >
      {children}
    </button>
  );
}

function Spinner() {
  return (
    <div className="py-12 text-center text-gray-400">
      <i className="fas fa-spinner fa-spin text-2xl" aria-hidden />
    </div>
  );
}

function ErrorMsg({ msg }: { msg: string }) {
  return <p className="text-sm text-red-600 py-2">{msg}</p>;
}

export default Transactions;
