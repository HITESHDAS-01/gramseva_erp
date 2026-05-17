import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  approveLoan,
  checkLoanEligibility,
  createLoan,
  disburseLoan,
  getLoan,
  getLoans,
  getMembers,
  recordRepayment,
  type CreateLoanInput,
  type Loan,
  type RepaymentInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-700',
  approved: 'bg-blue-100 text-blue-700',
  active: 'bg-green-100 text-green-700',
  closed: 'bg-gray-100 text-gray-500',
  defaulted: 'bg-red-100 text-red-700',
};

export function Loans() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [openLoanId, setOpenLoanId] = useState<number | null>(null);
  const [repayLoan, setRepayLoan] = useState<Loan | null>(null);

  const loans = useQuery({
    queryKey: ['loans', statusFilter],
    queryFn: () => getLoans(statusFilter || undefined),
  });

  const approveMut = useMutation({
    mutationFn: (id: number) => approveLoan(id, user?.id ?? 0),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['loans'] }),
  });

  const disburseMut = useMutation({
    mutationFn: (id: number) =>
      disburseLoan(id, new Date().toISOString().slice(0, 10), undefined, user?.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['loans'] });
      qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
    },
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Loans</h1>
          <p className="text-sm text-gray-500 mt-1">
            {loans.data?.length ?? 0} loan{(loans.data?.length ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex gap-2 items-end">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="active">Active</option>
            <option value="closed">Closed</option>
            <option value="defaulted">Defaulted</option>
          </select>
          <Button onClick={() => setShowCreate(true)}>
            <i className="fas fa-plus mr-2" aria-hidden /> New loan
          </Button>
        </div>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        {loans.isLoading ? (
          <div className="py-12 text-center text-gray-400">
            <i className="fas fa-spinner fa-spin text-2xl" aria-hidden />
          </div>
        ) : loans.isError ? (
          <p className="text-sm text-red-600">Failed to load loans.</p>
        ) : (loans.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No loans found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                  <th className="py-2 px-3">Loan no</th>
                  <th className="py-2 px-3">Member</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Rate</th>
                  <th className="py-2 px-3">Tenure</th>
                  <th className="py-2 px-3">Disbursed</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(loans.data ?? []).map((l) => (
                  <tr key={l.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-mono text-xs">{l.loan_no}</td>
                    <td className="py-2 px-3">#{l.member_id}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(l.amount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {l.interest_rate.toFixed(2)}%
                    </td>
                    <td className="py-2 px-3">{l.tenure_months}mo</td>
                    <td className="py-2 px-3">{safeFormatDate(l.disburse_date)}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          STATUS_COLORS[l.status] ?? 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {l.status === 'pending' && (
                        <button
                          onClick={() => approveMut.mutate(l.id)}
                          className="text-blue-700 hover:underline mr-3"
                        >
                          Approve
                        </button>
                      )}
                      {(l.status === 'approved' || l.status === 'pending') && (
                        <button
                          onClick={() => disburseMut.mutate(l.id)}
                          className="text-green-700 hover:underline mr-3"
                        >
                          Disburse
                        </button>
                      )}
                      {l.status === 'active' && (
                        <button
                          onClick={() => setRepayLoan(l)}
                          className="text-[#1e5a48] hover:underline mr-3"
                        >
                          Repay
                        </button>
                      )}
                      <button
                        onClick={() => setOpenLoanId(l.id)}
                        className="text-gray-600 hover:underline"
                      >
                        Details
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
        <CreateLoanModal
          onClose={() => setShowCreate(false)}
          performedBy={user?.id}
        />
      )}
      {openLoanId !== null && (
        <LoanDetailModal id={openLoanId} onClose={() => setOpenLoanId(null)} />
      )}
      {repayLoan && (
        <RepayModal
          loan={repayLoan}
          onClose={() => setRepayLoan(null)}
          performedBy={user?.id}
        />
      )}
    </div>
  );
}

function CreateLoanModal({
  onClose,
  performedBy,
}: {
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const members = useQuery({ queryKey: ['members', '', ''], queryFn: () => getMembers() });

  const [memberId, setMemberId] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('12');
  const [tenure, setTenure] = useState('12');
  const [g1, setG1] = useState<number | ''>('');
  const [g2, setG2] = useState<number | ''>('');
  const [collateral, setCollateral] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: (data: CreateLoanInput) => createLoan(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['loans'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const checkElig = async () => {
    setEligibility(null);
    if (!memberId || !amount) return;
    try {
      const r = await checkLoanEligibility(Number(memberId), parseFloat(amount));
      setEligibility(
        r.eligible
          ? `Eligible — max ${formatCurrency(r.max_loan)} (savings ${formatCurrency(
              r.total_savings,
            )} × ${r.savings_multiplier})`
          : r.reason ?? 'Not eligible',
      );
    } catch (e) {
      setEligibility(String(e));
    }
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!memberId) return setError('Select a member.');
    if (!amount || parseFloat(amount) <= 0) return setError('Amount must be positive.');
    createMut.mutate({
      member_id: Number(memberId),
      amount: parseFloat(amount),
      interest_rate: parseFloat(rate),
      tenure_months: parseInt(tenure, 10),
      guarantor1_id: g1 === '' ? null : Number(g1),
      guarantor2_id: g2 === '' ? null : Number(g2),
      collateral_desc: collateral.trim() || null,
      notes: notes.trim() || null,
      performed_by: performedBy,
    });
  };

  return (
    <Modal title="New loan" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <Label>Borrower *</Label>
          <select
            value={memberId}
            onChange={(e) => setMemberId(e.target.value === '' ? '' : Number(e.target.value))}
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
            <Label>Tenure (months)</Label>
            <Input
              type="number"
              min={1}
              value={tenure}
              onChange={(e) => setTenure(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Guarantor 1 (member)</Label>
            <select
              value={g1}
              onChange={(e) => setG1(e.target.value === '' ? '' : Number(e.target.value))}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">— None —</option>
              {(members.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_code} — {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Guarantor 2 (member)</Label>
            <select
              value={g2}
              onChange={(e) => setG2(e.target.value === '' ? '' : Number(e.target.value))}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">— None —</option>
              {(members.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_code} — {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Collateral description</Label>
          <Input value={collateral} onChange={(e) => setCollateral(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Notes</Label>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button type="button" onClick={checkElig} className="text-[#1e5a48] hover:underline">
            Check eligibility
          </button>
          {eligibility && <span className="text-gray-600">{eligibility}</span>}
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
            {createMut.isPending ? 'Creating…' : 'Create loan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function LoanDetailModal({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({ queryKey: ['loan', id], queryFn: () => getLoan(id) });
  if (detail.isLoading || !detail.data) {
    return (
      <Modal title="Loan details" onClose={onClose}>
        <div className="py-8 text-center text-gray-400">
          <i className="fas fa-spinner fa-spin text-2xl" aria-hidden />
        </div>
      </Modal>
    );
  }
  const d = detail.data;
  return (
    <Modal title={`Loan ${d.loan.loan_no}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 text-sm mb-4">
        <p>
          <span className="text-gray-500">Amount:</span> {formatCurrency(d.loan.amount)}
        </p>
        <p>
          <span className="text-gray-500">Status:</span> {d.loan.status}
        </p>
        <p>
          <span className="text-gray-500">Principal paid:</span> {formatCurrency(d.principal_paid)}
        </p>
        <p>
          <span className="text-gray-500">Outstanding:</span>{' '}
          {formatCurrency(d.principal_outstanding)}
        </p>
      </div>

      <h3 className="font-semibold text-[#0b3b2f] mt-3 mb-2">EMI schedule</h3>
      {d.schedule.length === 0 ? (
        <p className="text-sm text-gray-500">No schedule (loan not disbursed).</p>
      ) : (
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b">
                <th className="py-1 px-2">#</th>
                <th className="py-1 px-2">Due</th>
                <th className="py-1 px-2 text-right">Principal</th>
                <th className="py-1 px-2 text-right">Interest</th>
                <th className="py-1 px-2 text-right">EMI</th>
                <th className="py-1 px-2">Paid</th>
              </tr>
            </thead>
            <tbody>
              {d.schedule.map((s) => (
                <tr key={s.id} className="border-b border-gray-100">
                  <td className="py-1 px-2">{s.emi_no}</td>
                  <td className="py-1 px-2">{safeFormatDate(s.due_date)}</td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {formatCurrency(s.principal)}
                  </td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {formatCurrency(s.interest)}
                  </td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {formatCurrency(s.total_emi)}
                  </td>
                  <td className="py-1 px-2">
                    {s.is_paid ? <i className="fas fa-check text-green-600" aria-hidden /> : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="font-semibold text-[#0b3b2f] mt-4 mb-2">Repayments</h3>
      {d.repayments.length === 0 ? (
        <p className="text-sm text-gray-500">No repayments yet.</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-gray-500 border-b">
              <th className="py-1 px-2">Receipt</th>
              <th className="py-1 px-2">Date</th>
              <th className="py-1 px-2 text-right">Principal</th>
              <th className="py-1 px-2 text-right">Interest</th>
            </tr>
          </thead>
          <tbody>
            {d.repayments.map((r) => (
              <tr key={r.id} className="border-b border-gray-100">
                <td className="py-1 px-2 font-mono">{r.receipt_no}</td>
                <td className="py-1 px-2">{safeFormatDate(r.repay_date)}</td>
                <td className="py-1 px-2 text-right tabular-nums">
                  {formatCurrency(r.principal_paid)}
                </td>
                <td className="py-1 px-2 text-right tabular-nums">
                  {formatCurrency(r.interest_paid)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

function RepayModal({
  loan,
  onClose,
  performedBy,
}: {
  loan: Loan;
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
    mutationFn: (input: RepaymentInput) => recordRepayment(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['loans'] });
      qc.invalidateQueries({ queryKey: ['loan', loan.id] });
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
    <Modal title={`Repayment for ${loan.loan_no}`} onClose={onClose}>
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
            {mut.isPending ? 'Recording…' : 'Record repayment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default Loans;
