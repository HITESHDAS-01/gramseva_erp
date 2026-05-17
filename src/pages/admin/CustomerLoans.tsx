import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createCustomerLoan,
  getCustomerLoanSchedule,
  getCustomerLoans,
  getCustomers,
  getOverdueLoans,
  recordCustomerRepayment,
  type CreateCustomerLoanInput,
  type CustomerLoan,
  type CustomerRepaymentInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-green-100 text-green-700',
  closed: 'bg-gray-100 text-gray-500',
  defaulted: 'bg-red-100 text-red-700',
  written_off: 'bg-gray-200 text-gray-600',
};

type Tab = 'active' | 'overdue' | 'all';

export function CustomerLoans() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('active');
  const [showCreate, setShowCreate] = useState(false);
  const [repayFor, setRepayFor] = useState<CustomerLoan | null>(null);
  const [scheduleFor, setScheduleFor] = useState<CustomerLoan | null>(null);

  const loans = useQuery({
    queryKey: ['customer-loans', tab],
    queryFn: () => getCustomerLoans(tab === 'all' ? undefined : tab === 'active' ? 'active' : undefined),
  });

  const overdue = useQuery({
    queryKey: ['overdue-loans'],
    queryFn: () => getOverdueLoans(),
    enabled: tab === 'overdue',
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Customer Loans</h1>
          <p className="text-sm text-gray-500 mt-1">Lender mode</p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <i className="fas fa-plus mr-2" aria-hidden /> New loan
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow">
        <div className="flex border-b border-gray-200">
          <TabBtn active={tab === 'active'} onClick={() => setTab('active')}>
            Active
          </TabBtn>
          <TabBtn active={tab === 'overdue'} onClick={() => setTab('overdue')}>
            Overdue
          </TabBtn>
          <TabBtn active={tab === 'all'} onClick={() => setTab('all')}>
            All
          </TabBtn>
        </div>

        <div className="p-4">
          {tab === 'overdue' ? <OverdueTable q={overdue} /> : <LoansTable
              q={loans}
              onRepay={setRepayFor}
              onSchedule={setScheduleFor}
            />}
        </div>
      </div>

      {showCreate && (
        <CreateLoanModal onClose={() => setShowCreate(false)} performedBy={user?.id} />
      )}
      {repayFor && (
        <RepayModal
          loan={repayFor}
          onClose={() => setRepayFor(null)}
          performedBy={user?.id}
        />
      )}
      {scheduleFor && (
        <ScheduleModal loan={scheduleFor} onClose={() => setScheduleFor(null)} />
      )}
    </div>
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

function LoansTable({
  q,
  onRepay,
  onSchedule,
}: {
  q: ReturnType<typeof useQuery<CustomerLoan[]>>;
  onRepay: (l: CustomerLoan) => void;
  onSchedule: (l: CustomerLoan) => void;
}) {
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <p className="text-sm text-red-600">Failed to load.</p>;
  const list = q.data ?? [];
  if (list.length === 0) return <p className="py-8 text-center text-gray-500">No loans.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
            <th className="py-2 px-3">Loan no</th>
            <th className="py-2 px-3">Customer</th>
            <th className="py-2 px-3 text-right">Principal</th>
            <th className="py-2 px-3 text-right">Rate</th>
            <th className="py-2 px-3">Freq</th>
            <th className="py-2 px-3">Tenure</th>
            <th className="py-2 px-3">Disbursed</th>
            <th className="py-2 px-3">Status</th>
            <th className="py-2 px-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {list.map((l) => (
            <tr key={l.id} className="border-b border-gray-100">
              <td className="py-2 px-3 font-mono text-xs">{l.loan_no}</td>
              <td className="py-2 px-3">#{l.customer_id}</td>
              <td className="py-2 px-3 text-right tabular-nums">
                {formatCurrency(l.principal)}
              </td>
              <td className="py-2 px-3 text-right tabular-nums">
                {l.interest_rate.toFixed(2)}%
              </td>
              <td className="py-2 px-3 capitalize">{l.collection_freq}</td>
              <td className="py-2 px-3">
                {l.tenure_value} {l.tenure_unit}
              </td>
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
                {l.status === 'active' && (
                  <button
                    onClick={() => onRepay(l)}
                    className="text-[#1e5a48] hover:underline mr-3"
                  >
                    Repay
                  </button>
                )}
                <button
                  onClick={() => onSchedule(l)}
                  className="text-gray-600 hover:underline"
                >
                  Schedule
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OverdueTable({ q }: { q: ReturnType<typeof useQuery<any[]>> }) {
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <p className="text-sm text-red-600">Failed to load.</p>;
  const list = q.data ?? [];
  if (list.length === 0)
    return <p className="py-8 text-center text-gray-500">No overdue loans.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
            <th className="py-2 px-3">Loan no</th>
            <th className="py-2 px-3">Customer</th>
            <th className="py-2 px-3">Phone</th>
            <th className="py-2 px-3 text-right">Principal</th>
            <th className="py-2 px-3">Earliest overdue</th>
            <th className="py-2 px-3 text-right">Days</th>
            <th className="py-2 px-3 text-right">Installments</th>
            <th className="py-2 px-3 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r: any) => (
            <tr key={r.loan_id} className="border-b border-gray-100">
              <td className="py-2 px-3 font-mono text-xs">{r.loan_no}</td>
              <td className="py-2 px-3">{r.customer_name}</td>
              <td className="py-2 px-3">{r.phone ?? '—'}</td>
              <td className="py-2 px-3 text-right tabular-nums">
                {formatCurrency(r.principal)}
              </td>
              <td className="py-2 px-3">{safeFormatDate(r.earliest_overdue)}</td>
              <td className="py-2 px-3 text-right text-red-700 font-medium">
                {r.days_overdue}
              </td>
              <td className="py-2 px-3 text-right">{r.installments_overdue}</td>
              <td className="py-2 px-3 text-right tabular-nums">
                {formatCurrency(r.amount_overdue)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
  const customers = useQuery({ queryKey: ['customers', '', ''], queryFn: () => getCustomers() });

  const [customerId, setCustomerId] = useState<number | ''>('');
  const [principal, setPrincipal] = useState('');
  const [rate, setRate] = useState('24');
  const [freq, setFreq] = useState('monthly');
  const [tenureValue, setTenureValue] = useState('12');
  const [tenureUnit, setTenureUnit] = useState('months');
  const [disburseDate, setDisburseDate] = useState(new Date().toISOString().slice(0, 10));
  const [interestType, setInterestType] = useState('flat');
  const [collateralType, setCollateralType] = useState('');
  const [collateralDesc, setCollateralDesc] = useState('');
  const [collateralValue, setCollateralValue] = useState('');
  const [g1Name, setG1Name] = useState('');
  const [g1Phone, setG1Phone] = useState('');
  const [g2Name, setG2Name] = useState('');
  const [g2Phone, setG2Phone] = useState('');
  const [processingFee, setProcessingFee] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (data: CreateCustomerLoanInput) => createCustomerLoan(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-loans'] });
      qc.invalidateQueries({ queryKey: ['overdue-loans'] });
      qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!customerId) return setError('Select a customer.');
    if (parseFloat(principal) <= 0) return setError('Principal must be positive.');
    mut.mutate({
      customer_id: Number(customerId),
      principal: parseFloat(principal),
      interest_rate: parseFloat(rate),
      interest_type: interestType,
      collection_freq: freq,
      tenure_value: parseInt(tenureValue, 10),
      tenure_unit: tenureUnit,
      disburse_date: disburseDate,
      collateral_type: collateralType.trim() || null,
      collateral_desc: collateralDesc.trim() || null,
      collateral_value: collateralValue ? parseFloat(collateralValue) : null,
      guarantor1_name: g1Name.trim() || null,
      guarantor1_phone: g1Phone.trim() || null,
      guarantor2_name: g2Name.trim() || null,
      guarantor2_phone: g2Phone.trim() || null,
      processing_fee: parseFloat(processingFee || '0'),
      notes: notes.trim() || null,
      performed_by: performedBy,
    });
  };

  return (
    <Modal title="New customer loan" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Customer *">
          <select
            value={customerId}
            onChange={(e) =>
              setCustomerId(e.target.value === '' ? '' : Number(e.target.value))
            }
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">— Select —</option>
            {(customers.data ?? [])
              .filter((c) => c.is_active === 1)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.cust_code} — {c.name}
                </option>
              ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Principal *">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />
          </Field>
          <Field label="Rate % p.a.">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </Field>
          <Field label="Interest type">
            <select
              value={interestType}
              onChange={(e) => setInterestType(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="flat">Flat</option>
              <option value="reducing">Reducing</option>
              <option value="compound">Compound</option>
              <option value="simple_daily">Simple daily</option>
            </select>
          </Field>
          <Field label="Processing fee">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={processingFee}
              onChange={(e) => setProcessingFee(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Collection freq">
            <select
              value={freq}
              onChange={(e) => setFreq(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="lumpsum">Lumpsum</option>
            </select>
          </Field>
          <Field label="Tenure value">
            <Input
              type="number"
              min={1}
              value={tenureValue}
              onChange={(e) => setTenureValue(e.target.value)}
            />
          </Field>
          <Field label="Tenure unit">
            <select
              value={tenureUnit}
              onChange={(e) => setTenureUnit(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
              <option value="months">Months</option>
            </select>
          </Field>
          <Field label="Disburse date *">
            <Input
              type="date"
              value={disburseDate}
              onChange={(e) => setDisburseDate(e.target.value)}
            />
          </Field>
        </div>

        <details className="text-sm">
          <summary className="cursor-pointer text-[#1e5a48] font-medium">
            Collateral (optional)
          </summary>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
            <Field label="Type">
              <select
                value={collateralType}
                onChange={(e) => setCollateralType(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— None —</option>
                <option value="gold">Gold</option>
                <option value="land">Land</option>
                <option value="property">Property</option>
                <option value="cheque">Cheque</option>
                <option value="vehicle">Vehicle</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Description">
              <Input
                value={collateralDesc}
                onChange={(e) => setCollateralDesc(e.target.value)}
              />
            </Field>
            <Field label="Value">
              <Input
                type="number"
                min={0}
                step={0.01}
                value={collateralValue}
                onChange={(e) => setCollateralValue(e.target.value)}
              />
            </Field>
          </div>
        </details>

        <details className="text-sm">
          <summary className="cursor-pointer text-[#1e5a48] font-medium">
            Guarantors (optional)
          </summary>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
            <Field label="Guarantor 1 name">
              <Input value={g1Name} onChange={(e) => setG1Name(e.target.value)} />
            </Field>
            <Field label="Guarantor 1 phone">
              <Input value={g1Phone} onChange={(e) => setG1Phone(e.target.value)} />
            </Field>
            <Field label="Guarantor 2 name">
              <Input value={g2Name} onChange={(e) => setG2Name(e.target.value)} />
            </Field>
            <Field label="Guarantor 2 phone">
              <Input value={g2Phone} onChange={(e) => setG2Phone(e.target.value)} />
            </Field>
          </div>
        </details>

        <Field label="Notes">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>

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
            {mut.isPending ? 'Creating…' : 'Create + disburse'}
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
  loan: CustomerLoan;
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const [repayDate, setRepayDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interest, setInterest] = useState('');
  const [penalInterest, setPenalInterest] = useState('0');
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (input: CustomerRepaymentInput) => recordCustomerRepayment(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-loans'] });
      qc.invalidateQueries({ queryKey: ['overdue-loans'] });
      qc.invalidateQueries({ queryKey: ['dashboard-kpis'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const amt = parseFloat(amount || '0');
    const p = parseFloat(principal || '0');
    const i = parseFloat(interest || '0');
    if (amt <= 0) return setError('Amount must be positive.');
    if (p + i > amt + 0.005)
      return setError('Principal + interest cannot exceed total amount.');
    mut.mutate({
      loan_id: loan.id,
      repay_date: repayDate,
      amount_paid: amt,
      principal_paid: p,
      interest_paid: i,
      penal_interest: parseFloat(penalInterest || '0'),
      collection_method: method,
      notes: notes.trim() || null,
      recorded_by: performedBy,
    });
  };

  return (
    <Modal title={`Repayment for ${loan.loan_no}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Field label="Date *">
            <Input
              type="date"
              value={repayDate}
              onChange={(e) => setRepayDate(e.target.value)}
            />
          </Field>
          <Field label="Total amount *">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Method">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank">Bank</option>
            </select>
          </Field>
          <Field label="Principal portion">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />
          </Field>
          <Field label="Interest portion">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
            />
          </Field>
          <Field label="Penal interest">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={penalInterest}
              onChange={(e) => setPenalInterest(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Notes">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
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

function ScheduleModal({ loan, onClose }: { loan: CustomerLoan; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['customer-loan-schedule', loan.id],
    queryFn: () => getCustomerLoanSchedule(loan.id),
  });
  return (
    <Modal title={`Schedule — ${loan.loan_no}`} onClose={onClose}>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <p className="text-sm text-red-600">Failed to load.</p>
      ) : (
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b">
                <th className="py-1 px-2">#</th>
                <th className="py-1 px-2">Due</th>
                <th className="py-1 px-2 text-right">Principal</th>
                <th className="py-1 px-2 text-right">Interest</th>
                <th className="py-1 px-2 text-right">Total</th>
                <th className="py-1 px-2">Paid</th>
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((s) => (
                <tr key={s.id} className="border-b border-gray-100">
                  <td className="py-1 px-2">{s.installment_no}</td>
                  <td className="py-1 px-2">{safeFormatDate(s.due_date)}</td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {formatCurrency(s.principal)}
                  </td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {formatCurrency(s.interest)}
                  </td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {formatCurrency(s.total_due)}
                  </td>
                  <td className="py-1 px-2">
                    {s.is_paid ? (
                      <i className="fas fa-check text-green-600" aria-hidden />
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Spinner() {
  return (
    <div className="py-12 text-center text-gray-400">
      <i className="fas fa-spinner fa-spin text-2xl" aria-hidden />
    </div>
  );
}

export default CustomerLoans;
