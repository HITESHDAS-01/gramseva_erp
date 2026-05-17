import { useQuery } from '@tanstack/react-query';

import type { Member, MemberStatement } from '../../lib/tauriClient';
import { getSettings } from '../../lib/tauriClient';
import { Button } from '../ui/basic';
import { branding } from '../../config/branding';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

interface Props {
  member: Member;
  statement: MemberStatement;
  onClose: () => void;
}

/**
 * Printable member passbook. All data comes from props — the parent
 * (typically MemberProfile) is responsible for fetching it. This modal
 * doesn't call any Tauri commands directly.
 *
 * The CSS in index.css hides everything except `#printable-statement` when
 * printing, so window.print() produces a clean passbook page.
 */
export function StatementModal({ member, statement, onClose }: Props) {
  const { transactions, loans, total_saved, total_penalty } = statement;
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: getSettings });
  const orgName = settings?.org_name?.trim() || branding.orgName;
  const orgAddress = settings?.org_address?.trim();
  const orgPhone = settings?.org_phone?.trim();
  const orgRegNo = settings?.org_reg_no?.trim();

  const handlePrint = () => window.print();

  return (
    <div
      className="fixed inset-0 bg-black/40 z-30 flex items-center justify-center px-4 py-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0b3b2f] text-white px-5 py-3 rounded-t-2xl no-print">
          <h2 className="text-lg font-semibold">Member passbook</h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handlePrint}>
              <i className="fas fa-print mr-2" aria-hidden /> Print
            </Button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-white/10"
              aria-label="Close"
            >
              <i className="fas fa-times" aria-hidden />
            </button>
          </div>
        </div>

        <div id="printable-statement" className="p-6 text-sm text-gray-800">
          {/* Header */}
          <div className="text-center border-b border-gray-300 pb-4 mb-4">
            <h1 className="text-2xl font-bold text-[#0b3b2f]">{orgName}</h1>
            {(orgRegNo || orgAddress || orgPhone) && (
              <p className="text-xs text-gray-500 mt-1">
                {[orgRegNo && `Reg ${orgRegNo}`, orgAddress, orgPhone]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <p className="mt-2 text-xs uppercase tracking-wider text-gray-500">
              Member passbook
            </p>
          </div>

          {/* Member details */}
          <section className="grid grid-cols-2 gap-y-1 gap-x-6 mb-5">
            <Row k="Name" v={member.name} />
            <Row k="Member code" v={member.member_code} />
            <Row k="Phone" v={member.phone ?? '—'} />
            <Row k="Category" v={member.category ?? '—'} />
            <Row k="Joined" v={safeFormatDate(member.join_date)} />
            <Row k="Savings term" v={`${member.savings_term_months} months`} />
            <Row k="Fixed monthly" v={formatCurrency(member.fixed_monthly_amount)} />
            <Row k="Status" v={member.is_active === 1 ? 'Active' : 'Inactive'} />
          </section>

          {/* Totals */}
          <section className="grid grid-cols-3 gap-3 mb-5">
            <SummaryBox label="Total saved" value={formatCurrency(total_saved)} />
            <SummaryBox label="Penalty paid" value={formatCurrency(total_penalty)} />
            <SummaryBox
              label="Open loans"
              value={String(loans.filter((l) => l.status === 'active').length)}
            />
          </section>

          {/* Savings history */}
          <section className="mb-5">
            <h3 className="font-semibold text-[#0b3b2f] mb-2 border-b border-gray-200 pb-1">
              Savings history ({transactions.length})
            </h3>
            {transactions.length === 0 ? (
              <p className="text-gray-500">No transactions recorded.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-600 border-b border-gray-200">
                    <th className="py-1 px-2">Receipt</th>
                    <th className="py-1 px-2">Date</th>
                    <th className="py-1 px-2">For month</th>
                    <th className="py-1 px-2 text-right">Amount</th>
                    <th className="py-1 px-2 text-right">Penalty</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={t.id} className="border-b border-gray-100">
                      <td className="py-1 px-2 font-mono">{t.receipt_no}</td>
                      <td className="py-1 px-2">{safeFormatDate(t.txn_date)}</td>
                      <td className="py-1 px-2">{t.month_for}</td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        {formatCurrency(t.amount)}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        {t.penalty > 0 ? formatCurrency(t.penalty) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Loans */}
          <section>
            <h3 className="font-semibold text-[#0b3b2f] mb-2 border-b border-gray-200 pb-1">
              Loans ({loans.length})
            </h3>
            {loans.length === 0 ? (
              <p className="text-gray-500">No loans on record.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-600 border-b border-gray-200">
                    <th className="py-1 px-2">Loan no</th>
                    <th className="py-1 px-2 text-right">Amount</th>
                    <th className="py-1 px-2 text-right">Rate</th>
                    <th className="py-1 px-2">Tenure</th>
                    <th className="py-1 px-2">Disbursed</th>
                    <th className="py-1 px-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loans.map((l) => (
                    <tr key={l.id} className="border-b border-gray-100">
                      <td className="py-1 px-2 font-mono">{l.loan_no}</td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        {formatCurrency(l.amount)}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        {l.interest_rate.toFixed(2)}%
                      </td>
                      <td className="py-1 px-2">{l.tenure_months}mo</td>
                      <td className="py-1 px-2">{safeFormatDate(l.disburse_date)}</td>
                      <td className="py-1 px-2 capitalize">{l.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Footer */}
          <div className="mt-6 pt-3 border-t border-gray-300 flex justify-between text-xs text-gray-500">
            <span>Generated {safeFormatDate(new Date(), 'dd MMM yyyy HH:mm')}</span>
            <span>{orgName}</span>
          </div>
        </div>
      </div>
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

function SummaryBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-gray-200 rounded-md p-3">
      <p className="text-xs uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-lg font-bold text-[#0b3b2f] mt-1">{value}</p>
    </div>
  );
}

export default StatementModal;
