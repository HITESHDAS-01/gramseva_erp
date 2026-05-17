import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import {
  getBalanceSheet,
  getCollectionReport,
  getDefaulters,
  getMaturityReport,
  getPLStatement,
  type PLLine,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

type Tab = 'pl' | 'balance' | 'collection' | 'maturity' | 'defaulters';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
function startOfYear(): string {
  return `${new Date().getFullYear()}-01-01`;
}
function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function Reports() {
  const [tab, setTab] = useState<Tab>('pl');

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[#0b3b2f]">Reports</h1>
        <p className="text-sm text-gray-500 mt-1">
          Financial statements + operational reports.
        </p>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow">
        <div className="flex border-b border-gray-200 overflow-x-auto">
          <Tab active={tab === 'pl'} onClick={() => setTab('pl')}>
            P&L
          </Tab>
          <Tab active={tab === 'balance'} onClick={() => setTab('balance')}>
            Balance Sheet
          </Tab>
          <Tab active={tab === 'collection'} onClick={() => setTab('collection')}>
            Collections
          </Tab>
          <Tab active={tab === 'maturity'} onClick={() => setTab('maturity')}>
            Maturity
          </Tab>
          <Tab active={tab === 'defaulters'} onClick={() => setTab('defaulters')}>
            Defaulters
          </Tab>
        </div>

        <div className="p-5">
          {tab === 'pl' && <PLReport />}
          {tab === 'balance' && <BalanceSheetReport />}
          {tab === 'collection' && <CollectionReportTab />}
          {tab === 'maturity' && <MaturityReportTab />}
          {tab === 'defaulters' && <DefaultersReportTab />}
        </div>
      </div>
    </div>
  );
}

// ── P&L ──────────────────────────────────────────────────────────

function PLReport() {
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());
  const q = useQuery({
    queryKey: ['pl', from, to],
    queryFn: () => getPLStatement(from, to),
  });

  return (
    <div className="space-y-4">
      <DateRangeBar from={from} to={to} onFrom={setFrom} onTo={setTo} />
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorMsg msg="Failed to load P&L." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <LineTable title="Income" lines={q.data!.income} total={q.data!.income_total} />
          <LineTable
            title="Expenses"
            lines={q.data!.expenses}
            total={q.data!.expenses_total}
          />
          <div className="md:col-span-2 bg-[#1e5a48] text-white rounded-xl p-4 flex justify-between">
            <span className="font-medium">Net surplus</span>
            <span className="text-xl font-bold tabular-nums">
              {formatCurrency(q.data!.net_surplus)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Balance sheet ────────────────────────────────────────────────

function BalanceSheetReport() {
  const [asOf, setAsOf] = useState(today());
  const q = useQuery({
    queryKey: ['balance-sheet', asOf],
    queryFn: () => getBalanceSheet(asOf),
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-3 items-end">
        <div className="space-y-1.5">
          <Label>As of date</Label>
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </div>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorMsg msg="Failed to load balance sheet." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <LineTable title="Assets" lines={q.data!.assets} total={q.data!.assets_total} />
          <LineTable
            title="Liabilities"
            lines={q.data!.liabilities}
            total={q.data!.liabilities_total}
          />
          <div className="md:col-span-2 bg-[#1e5a48] text-white rounded-xl p-4 flex justify-between">
            <span className="font-medium">Net worth</span>
            <span className="text-xl font-bold tabular-nums">
              {formatCurrency(q.data!.net_worth)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Collection ───────────────────────────────────────────────────

function CollectionReportTab() {
  const [month, setMonth] = useState(currentMonth());
  const q = useQuery({
    queryKey: ['collection-report', month],
    queryFn: () => getCollectionReport(month),
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-3 items-end">
        <div className="space-y-1.5">
          <Label>Month</Label>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorMsg msg="Failed to load." />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat label="Expected" value={formatCurrency(q.data!.total_expected)} />
            <Stat label="Collected" value={formatCurrency(q.data!.total_collected)} />
            <Stat label="Members paid" value={String(q.data!.members_paid)} />
            <Stat label="Pending" value={String(q.data!.members_pending)} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3 text-right">Expected</th>
                  <th className="py-2 px-3 text-right">Paid</th>
                  <th className="py-2 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {q.data!.rows.map((r) => (
                  <tr key={r.member_id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-mono text-xs">{r.member_code}</td>
                    <td className="py-2 px-3">{r.name}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(r.expected)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {r.is_paid ? formatCurrency(r.paid) : '—'}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {r.is_paid ? (
                        <span className="text-green-600">Paid</span>
                      ) : (
                        <span className="text-amber-600">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Maturity ─────────────────────────────────────────────────────

function MaturityReportTab() {
  const q = useQuery({ queryKey: ['maturity-report'], queryFn: getMaturityReport });

  return (
    <div>
      <p className="text-sm text-gray-500 mb-3">
        Members maturing in the next 90 days, sorted by earliest first.
      </p>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorMsg msg="Failed to load." />
      ) : (q.data ?? []).length === 0 ? (
        <p className="py-6 text-center text-gray-500">No members maturing in the next 90 days.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                <th className="py-2 px-3">Code</th>
                <th className="py-2 px-3">Name</th>
                <th className="py-2 px-3">Joined</th>
                <th className="py-2 px-3">Maturity</th>
                <th className="py-2 px-3 text-right">Days left</th>
                <th className="py-2 px-3 text-right">Total saved</th>
                <th className="py-2 px-3 text-right">Expected total</th>
              </tr>
            </thead>
            <tbody>
              {q.data!.map((r) => (
                <tr key={r.member_id} className="border-b border-gray-100">
                  <td className="py-2 px-3 font-mono text-xs">{r.member_code}</td>
                  <td className="py-2 px-3">{r.name}</td>
                  <td className="py-2 px-3">{safeFormatDate(r.join_date)}</td>
                  <td className="py-2 px-3">{safeFormatDate(r.maturity_date)}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{r.days_to_maturity}</td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatCurrency(r.total_saved)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatCurrency(r.expected_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Defaulters ───────────────────────────────────────────────────

function DefaultersReportTab() {
  const [month, setMonth] = useState(currentMonth());
  const q = useQuery({
    queryKey: ['defaulters', month],
    queryFn: () => getDefaulters(month),
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-3 items-end">
        <div className="space-y-1.5">
          <Label>Month</Label>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : q.isError ? (
        <ErrorMsg msg="Failed to load." />
      ) : (q.data ?? []).length === 0 ? (
        <p className="py-6 text-center text-gray-500">No defaulters for {month}.</p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
          {q.data!.map((m) => (
            <li key={m.id} className="border border-gray-200 rounded-md px-3 py-2">
              <p className="font-medium">{m.name}</p>
              <p className="text-xs text-gray-500">{m.member_code}</p>
              {m.phone && <p className="text-xs text-gray-400">{m.phone}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Shared bits ──────────────────────────────────────────────────

function Tab({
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
      className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
        active
          ? 'border-[#1e5a48] text-[#1e5a48]'
          : 'border-transparent text-gray-500 hover:text-gray-800'
      }`}
    >
      {children}
    </button>
  );
}

function DateRangeBar({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string;
  to: string;
  onFrom: (s: string) => void;
  onTo: (s: string) => void;
}) {
  return (
    <div className="flex gap-3 items-end">
      <div className="space-y-1.5">
        <Label>From</Label>
        <Input type="date" value={from} onChange={(e) => onFrom(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>To</Label>
        <Input type="date" value={to} onChange={(e) => onTo(e.target.value)} />
      </div>
      <Button variant="outline" onClick={() => window.print()}>
        <i className="fas fa-print mr-2" aria-hidden /> Print
      </Button>
    </div>
  );
}

function LineTable({
  title,
  lines,
  total,
}: {
  title: string;
  lines: PLLine[];
  total: number;
}) {
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <div className="bg-gray-50 px-4 py-2 font-semibold text-[#0b3b2f]">{title}</div>
      <table className="w-full text-sm">
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="border-b border-gray-100">
              <td className="py-1.5 px-3">{l.label}</td>
              <td className="py-1.5 px-3 text-right tabular-nums">
                {formatCurrency(l.amount)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold bg-gray-50">
            <td className="py-2 px-3">Total</td>
            <td className="py-2 px-3 text-right tabular-nums">{formatCurrency(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-gray-50 rounded-xl px-4 py-3 border border-gray-200">
      <p className="text-xs uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-lg font-bold text-[#0b3b2f] mt-1">{value}</p>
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

function ErrorMsg({ msg }: { msg: string }) {
  return <p className="text-sm text-red-600 py-2">{msg}</p>;
}

export default Reports;
