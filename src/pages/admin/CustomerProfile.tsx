import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { getCustomerStatement } from '../../lib/tauriClient';
import { Button } from '../../components/ui/basic';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

export function CustomerProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const customerId = Number(id);

  const stmt = useQuery({
    queryKey: ['customer-statement', customerId],
    queryFn: () => getCustomerStatement(customerId),
    enabled: Number.isFinite(customerId),
  });

  if (stmt.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-[#1e5a48]">
        <i className="fas fa-spinner fa-spin text-3xl" aria-hidden />
      </div>
    );
  }

  if (stmt.isError || !stmt.data) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
        Customer not found.
        <div className="mt-3">
          <Button variant="outline" onClick={() => navigate('/customers')}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  const { customer, loans, repayments, total_principal, total_paid } = stmt.data;

  return (
    <div className="space-y-5">
      <header>
        <Link to="/customers" className="text-sm text-[#1e5a48] hover:underline">
          <i className="fas fa-arrow-left mr-1" aria-hidden /> Customers
        </Link>
        <h1 className="text-2xl font-bold text-[#0b3b2f] mt-2">{customer.name}</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {customer.cust_code}
          {customer.area && <> · {customer.area}</>}
          {customer.is_active === 0 && <span className="ml-2 text-red-600">inactive</span>}
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Summary label="Total loaned" value={formatCurrency(total_principal)} tone="amber" />
        <Summary label="Total repaid" value={formatCurrency(total_paid)} tone="green" />
        <Summary
          label="Active loans"
          value={String(loans.filter((l) => l.status === 'active').length)}
          tone="blue"
        />
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">Customer details</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6 text-sm">
          <Row k="Phone" v={customer.phone ?? '—'} />
          <Row k="Alt phone" v={customer.phone2 ?? '—'} />
          <Row k="Address" v={customer.address ?? '—'} />
          <Row k="Occupation" v={customer.occupation ?? '—'} />
          <Row k="ID type" v={customer.id_type ?? '—'} />
          <Row k="ID number" v={customer.id_number ?? '—'} />
        </dl>
        {customer.notes && (
          <p className="mt-4 text-sm bg-gray-50 border border-gray-200 rounded-md p-3 text-gray-700">
            {customer.notes}
          </p>
        )}
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">Loans ({loans.length})</h2>
        {loans.length === 0 ? (
          <p className="text-sm text-gray-500">No loans on record.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                <th className="py-2 px-3">Loan no</th>
                <th className="py-2 px-3 text-right">Principal</th>
                <th className="py-2 px-3 text-right">Rate</th>
                <th className="py-2 px-3">Disbursed</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {loans.map((l) => (
                <tr key={l.id} className="border-b border-gray-100">
                  <td className="py-2 px-3 font-mono text-xs">{l.loan_no}</td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatCurrency(l.principal)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {l.interest_rate.toFixed(2)}%
                  </td>
                  <td className="py-2 px-3">{safeFormatDate(l.disburse_date)}</td>
                  <td className="py-2 px-3 capitalize">{l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">
          Repayments ({repayments.length})
        </h2>
        {repayments.length === 0 ? (
          <p className="text-sm text-gray-500">No repayments yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                <th className="py-2 px-3">Receipt</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 px-3 text-right">Principal</th>
                <th className="py-2 px-3 text-right">Interest</th>
              </tr>
            </thead>
            <tbody>
              {repayments.map((r) => (
                <tr key={r.id} className="border-b border-gray-100">
                  <td className="py-2 px-3 font-mono text-xs">{r.receipt_no}</td>
                  <td className="py-2 px-3">{safeFormatDate(r.repay_date)}</td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatCurrency(r.amount_paid)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatCurrency(r.principal_paid)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatCurrency(r.interest_paid)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-gray-500">{k}</dt>
      <dd className="text-gray-900">{v}</dd>
    </>
  );
}

function Summary({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'green' | 'amber' | 'blue';
}) {
  const bg =
    tone === 'green' ? 'bg-[#1e5a48]' : tone === 'amber' ? 'bg-[#f7b05e]' : 'bg-blue-600';
  return (
    <div className="bg-white rounded-2xl shadow border border-gray-100 p-5 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-xl ${bg}`} />
      <div>
        <p className="text-xs uppercase text-gray-500 font-medium">{label}</p>
        <p className="text-xl font-bold text-[#0b3b2f] mt-1">{value}</p>
      </div>
    </div>
  );
}

export default CustomerProfile;
