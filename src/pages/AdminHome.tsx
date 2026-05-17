import { useQuery } from '@tanstack/react-query';

import { getDashboardKpis, getRecentActivity, type AuditEntry } from '../lib/tauriClient';
import { formatCurrency, safeFormatDate } from '../lib/utils';

interface KPICardProps {
  label: string;
  value: string;
  icon: string;
  tone: 'green' | 'amber' | 'red' | 'blue';
  sub?: string;
}

const TONE_BG: Record<KPICardProps['tone'], string> = {
  green: 'bg-[#1e5a48]',
  amber: 'bg-[#f7b05e]',
  red: 'bg-red-500',
  blue: 'bg-blue-600',
};

const TONE_TEXT: Record<KPICardProps['tone'], string> = {
  green: 'text-[#1e5a48]',
  amber: 'text-[#b97f2e]',
  red: 'text-red-600',
  blue: 'text-blue-600',
};

function KPICard({ label, value, icon, tone, sub }: KPICardProps) {
  return (
    <div className="bg-white rounded-2xl shadow border border-gray-100 p-5 flex items-start gap-4">
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 ${TONE_BG[tone]}`}
      >
        <i className={`${icon} text-lg`} aria-hidden />
      </div>
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wider text-gray-500 font-medium">{label}</p>
        <p className={`text-2xl font-bold mt-1 ${TONE_TEXT[tone]} truncate`}>{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function actionTone(action: string): string {
  if (action === 'INSERT') return 'bg-green-100 text-green-800';
  if (action === 'UPDATE') return 'bg-blue-100 text-blue-800';
  if (action === 'DELETE') return 'bg-red-100 text-red-800';
  return 'bg-gray-100 text-gray-800';
}

function ActivityRow({ entry }: { entry: AuditEntry }) {
  return (
    <li className="flex items-start gap-3 py-3 border-b border-gray-100 last:border-b-0">
      <span
        className={`text-xs font-medium px-2 py-0.5 rounded-full ${actionTone(entry.action)}`}
      >
        {entry.action}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-800 truncate">
          {entry.table_name} #{entry.record_id}
        </p>
        <p className="text-xs text-gray-500">
          {entry.performer_name ?? 'system'} ·{' '}
          {safeFormatDate(entry.performed_at, 'dd MMM yyyy HH:mm')}
        </p>
      </div>
    </li>
  );
}

export function AdminHome() {
  const kpis = useQuery({
    queryKey: ['dashboard-kpis'],
    queryFn: getDashboardKpis,
  });

  const activity = useQuery({
    queryKey: ['recent-activity', 10],
    queryFn: () => getRecentActivity(10),
  });

  if (kpis.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-[#1e5a48]">
        <i className="fas fa-spinner fa-spin text-3xl" aria-hidden />
      </div>
    );
  }

  if (kpis.isError) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
        Failed to load dashboard: {String((kpis.error as Error)?.message ?? kpis.error)}
      </div>
    );
  }

  const k = kpis.data!;

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            As of {safeFormatDate(k.as_of, 'dd MMM yyyy')}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="Total Treasury"
          value={formatCurrency(k.total_treasury)}
          icon="fas fa-wallet"
          tone="green"
        />
        <KPICard
          label="Active Loans Out"
          value={formatCurrency(k.active_loans_out)}
          icon="fas fa-landmark"
          tone="amber"
        />
        <KPICard
          label="Interest Earned"
          value={formatCurrency(k.total_interest_earned)}
          icon="fas fa-percentage"
          tone="green"
        />
        <KPICard
          label="Penalty Collected"
          value={formatCurrency(k.total_penalty_collected)}
          icon="fas fa-exclamation-triangle"
          tone="amber"
        />
        <KPICard
          label="This Month's Collection"
          value={formatCurrency(k.current_month_collection)}
          icon="fas fa-hand-holding-usd"
          tone="blue"
        />
        <KPICard
          label="Active Members"
          value={k.total_active_members.toLocaleString('en-IN')}
          icon="fas fa-users"
          tone="green"
        />
        <KPICard
          label="Pending Installments"
          value={k.pending_installments.toLocaleString('en-IN')}
          icon="fas fa-hourglass-half"
          tone="amber"
          sub="members yet to pay this month"
        />
        <KPICard
          label="Overdue Loans"
          value={k.overdue_loans.toLocaleString('en-IN')}
          icon="fas fa-bell"
          tone="red"
          sub="active loans with missed EMI"
        />
      </section>

      <section className="bg-white rounded-2xl shadow border border-gray-100 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-[#0b3b2f]">Recent activity</h2>
          {activity.isFetching && (
            <i className="fas fa-spinner fa-spin text-gray-400 text-sm" aria-hidden />
          )}
        </div>
        {activity.isError ? (
          <p className="text-sm text-red-600">Failed to load activity.</p>
        ) : (activity.data ?? []).length === 0 ? (
          <p className="text-sm text-gray-500">No activity yet.</p>
        ) : (
          <ul>
            {activity.data!.map((entry) => (
              <ActivityRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default AdminHome;
