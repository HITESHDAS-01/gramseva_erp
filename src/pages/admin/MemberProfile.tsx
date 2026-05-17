import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { getMemberStatement } from '../../lib/tauriClient';
import { Button } from '../../components/ui/basic';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

export function MemberProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const memberId = Number(id);

  const stmt = useQuery({
    queryKey: ['member-statement', memberId],
    queryFn: () => getMemberStatement(memberId),
    enabled: Number.isFinite(memberId),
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
        Member not found.
        <div className="mt-3">
          <Button variant="outline" onClick={() => navigate('/members')}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  const { member, transactions, loans, total_saved, total_penalty } = stmt.data;

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <Link to="/members" className="text-sm text-[#1e5a48] hover:underline">
            <i className="fas fa-arrow-left mr-1" aria-hidden /> Members
          </Link>
          <h1 className="text-2xl font-bold text-[#0b3b2f] mt-2">{member.name}</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {member.member_code}
            {member.category && <> · {member.category}</>}
            {member.is_active === 0 && (
              <span className="ml-2 text-red-600">inactive</span>
            )}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryCard label="Total saved" value={formatCurrency(total_saved)} tone="green" />
        <SummaryCard
          label="Penalty paid"
          value={formatCurrency(total_penalty)}
          tone="amber"
        />
        <SummaryCard
          label="Open loans"
          value={String(loans.filter((l) => l.status === 'active').length)}
          tone="blue"
        />
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">Member details</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6 text-sm">
          <Row k="Phone" v={member.phone ?? '—'} />
          <Row k="Joined" v={safeFormatDate(member.join_date)} />
          <Row k="Savings term" v={`${member.savings_term_months} months`} />
          <Row k="Fixed monthly" v={formatCurrency(member.fixed_monthly_amount)} />
        </dl>
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">
          Savings history ({transactions.length})
        </h2>
        {transactions.length === 0 ? (
          <p className="text-sm text-gray-500">No transactions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                  <th className="py-2 px-3">Receipt</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">For month</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Penalty</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-mono text-xs">{t.receipt_no}</td>
                    <td className="py-2 px-3">{safeFormatDate(t.txn_date)}</td>
                    <td className="py-2 px-3">{t.month_for}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(t.amount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-amber-700">
                      {t.penalty > 0 ? formatCurrency(t.penalty) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">Loans ({loans.length})</h2>
        {loans.length === 0 ? (
          <p className="text-sm text-gray-500">No loans on record.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                  <th className="py-2 px-3">Loan no</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Rate %</th>
                  <th className="py-2 px-3">Tenure</th>
                  <th className="py-2 px-3">Disbursed</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {loans.map((l) => (
                  <tr key={l.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-mono text-xs">{l.loan_no}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(l.amount)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {l.interest_rate.toFixed(2)}
                    </td>
                    <td className="py-2 px-3">{l.tenure_months} mo</td>
                    <td className="py-2 px-3">{safeFormatDate(l.disburse_date)}</td>
                    <td className="py-2 px-3 capitalize">{l.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

function SummaryCard({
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

export default MemberProfile;
