import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createFinancerLoan,
  getCustomers,
  getFinancerLoans,
  getProducts,
  markRepossessed,
  recordFinancerRepayment,
  type CreateFinancerLoanInput,
  type FinancerLoan,
  type FinancerRepaymentInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { formatCurrency } from '../../lib/utils';

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-green-100 text-green-700',
  closed: 'bg-gray-100 text-gray-500',
  repossessed: 'bg-red-100 text-red-700',
  defaulted: 'bg-amber-100 text-amber-700',
};

export function FinancerLoans() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [repayFor, setRepayFor] = useState<FinancerLoan | null>(null);
  const [repoFor, setRepoFor] = useState<FinancerLoan | null>(null);

  const list = useQuery({
    queryKey: ['financer-loans', statusFilter],
    queryFn: () => getFinancerLoans(statusFilter || undefined),
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">EMI Loans</h1>
          <p className="text-sm text-gray-500 mt-1">Financer mode — product-linked EMI</p>
        </div>
        <div className="flex gap-2 items-end">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="closed">Closed</option>
            <option value="repossessed">Repossessed</option>
            <option value="defaulted">Defaulted</option>
          </select>
          <Button onClick={() => setShowCreate(true)}>
            <i className="fas fa-plus mr-2" aria-hidden /> New EMI
          </Button>
        </div>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No EMI loans yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Loan no</th>
                  <th className="py-2 px-3">Customer</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3 text-right">Price</th>
                  <th className="py-2 px-3 text-right">Financed</th>
                  <th className="py-2 px-3 text-right">EMI</th>
                  <th className="py-2 px-3">EMIs</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((l) => (
                  <tr key={l.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-mono text-xs">{l.loan_no}</td>
                    <td className="py-2 px-3">#{l.customer_id}</td>
                    <td className="py-2 px-3">
                      <p className="font-medium">{l.product_name}</p>
                      {l.serial_no && (
                        <p className="text-xs text-gray-500 font-mono">{l.serial_no}</p>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(l.product_price)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(l.financed_amount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(l.emi_amount)}
                    </td>
                    <td className="py-2 px-3">
                      {l.total_emis} {l.collection_freq.slice(0, 1)}
                    </td>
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
                        <>
                          <button
                            onClick={() => setRepayFor(l)}
                            className="text-[#1e5a48] hover:underline mr-3"
                          >
                            Pay EMI
                          </button>
                          <button
                            onClick={() => setRepoFor(l)}
                            className="text-red-700 hover:underline"
                          >
                            Repossess
                          </button>
                        </>
                      )}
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
      {repoFor && (
        <RepossessModal
          loan={repoFor}
          onClose={() => setRepoFor(null)}
          performedBy={user?.id}
        />
      )}
    </div>
  );
}

function CreateModal({ onClose, performedBy }: { onClose: () => void; performedBy?: number }) {
  const qc = useQueryClient();
  const customers = useQuery({ queryKey: ['customers', '', ''], queryFn: () => getCustomers() });
  const products = useQuery({ queryKey: ['products', '', ''], queryFn: () => getProducts() });

  const [customerId, setCustomerId] = useState<number | ''>('');
  const [productId, setProductId] = useState<number | ''>('');
  const [productName, setProductName] = useState('');
  const [productBrand, setProductBrand] = useState('');
  const [serialNo, setSerialNo] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [downPayment, setDownPayment] = useState('0');
  const [emiAmount, setEmiAmount] = useState('');
  const [totalEmis, setTotalEmis] = useState('12');
  const [freq, setFreq] = useState('monthly');
  const [disburseDate, setDisburseDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // When a product is picked, copy snapshot fields.
  const onProductChange = (id: number | '') => {
    setProductId(id);
    if (id !== '') {
      const p = (products.data ?? []).find((x) => x.id === id);
      if (p) {
        setProductName(p.name);
        setProductBrand(p.brand ?? '');
        if (!productPrice && p.mrp != null) setProductPrice(String(p.mrp));
      }
    }
  };

  const mut = useMutation({
    mutationFn: (data: CreateFinancerLoanInput) => createFinancerLoan(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['financer-loans'] });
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
    if (!productName.trim()) return setError('Product name required.');
    if (parseFloat(productPrice) <= 0) return setError('Price must be positive.');
    if (parseFloat(emiAmount) <= 0) return setError('EMI amount must be positive.');
    mut.mutate({
      customer_id: Number(customerId),
      product_id: productId === '' ? null : Number(productId),
      product_name: productName.trim(),
      product_brand: productBrand.trim() || null,
      serial_no: serialNo.trim() || null,
      product_price: parseFloat(productPrice),
      down_payment: parseFloat(downPayment || '0'),
      emi_amount: parseFloat(emiAmount),
      total_emis: parseInt(totalEmis, 10),
      collection_freq: freq,
      disburse_date: disburseDate,
      notes: notes.trim() || null,
      performed_by: performedBy,
    });
  };

  return (
    <Modal title="New EMI loan" onClose={onClose}>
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

        <Field label="Product (from catalogue)">
          <select
            value={productId}
            onChange={(e) =>
              onProductChange(e.target.value === '' ? '' : Number(e.target.value))
            }
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">— Custom (enter below) —</option>
            {(products.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.product_code} — {p.name} {p.brand ? `(${p.brand})` : ''}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="Product name *">
            <Input value={productName} onChange={(e) => setProductName(e.target.value)} />
          </Field>
          <Field label="Brand">
            <Input value={productBrand} onChange={(e) => setProductBrand(e.target.value)} />
          </Field>
          <Field label="Serial number">
            <Input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Price *">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={productPrice}
              onChange={(e) => setProductPrice(e.target.value)}
            />
          </Field>
          <Field label="Down payment">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={downPayment}
              onChange={(e) => setDownPayment(e.target.value)}
            />
          </Field>
          <Field label="EMI amount *">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={emiAmount}
              onChange={(e) => setEmiAmount(e.target.value)}
            />
          </Field>
          <Field label="Number of EMIs *">
            <Input
              type="number"
              min={1}
              value={totalEmis}
              onChange={(e) => setTotalEmis(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Collection freq">
            <select
              value={freq}
              onChange={(e) => setFreq(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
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
  loan: FinancerLoan;
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const [repayDate, setRepayDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState(String(loan.emi_amount));
  const [lateFee, setLateFee] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (input: FinancerRepaymentInput) => recordFinancerRepayment(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['financer-loans'] });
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
      loan_id: loan.id,
      repay_date: repayDate,
      amount_paid: parseFloat(amount),
      late_fee_paid: parseFloat(lateFee || '0'),
      notes: notes.trim() || null,
      recorded_by: performedBy,
    });
  };

  return (
    <Modal title={`EMI payment — ${loan.loan_no}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="Date *">
            <Input
              type="date"
              value={repayDate}
              onChange={(e) => setRepayDate(e.target.value)}
            />
          </Field>
          <Field label="Amount *">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Late fee">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={lateFee}
              onChange={(e) => setLateFee(e.target.value)}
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
            {mut.isPending ? 'Recording…' : 'Record'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RepossessModal({
  loan,
  onClose,
  performedBy,
}: {
  loan: FinancerLoan;
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: () => markRepossessed(loan.id, date, notes.trim() || null, performedBy),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['financer-loans'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  return (
    <Modal title={`Repossess — ${loan.loan_no}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          Marks <strong>{loan.product_name}</strong> as repossessed. The loan status
          becomes <code>repossessed</code> and no further EMIs can be recorded against it.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Repossession date *">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
          <Button onClick={() => mut.mutate()} disabled={mut.isPending}>
            {mut.isPending ? 'Saving…' : 'Confirm repossession'}
          </Button>
        </div>
      </div>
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

export default FinancerLoans;
