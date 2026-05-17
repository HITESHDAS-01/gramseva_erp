import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createRoute,
  generateCollectionSheet,
  getCollectionSheet,
  getDailySummary,
  getRoutes,
  markCollected,
  submitSheet,
  type CollectionEntry,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function Collections() {
  const qc = useQueryClient();
  const [date, setDate] = useState(today());
  const [routeId, setRouteId] = useState<number | ''>('');
  const [freq, setFreq] = useState('daily');
  const [sheetId, setSheetId] = useState<number | null>(null);
  const [showNewRoute, setShowNewRoute] = useState(false);

  const routes = useQuery({ queryKey: ['routes'], queryFn: getRoutes });
  const summary = useQuery({
    queryKey: ['daily-summary', date],
    queryFn: () => getDailySummary(date),
  });
  const sheet = useQuery({
    queryKey: ['collection-sheet', sheetId],
    queryFn: () => (sheetId ? getCollectionSheet(sheetId) : Promise.resolve(null)),
    enabled: sheetId !== null,
  });

  const generateMut = useMutation({
    mutationFn: () => {
      if (routeId === '') throw new Error('Pick a route first.');
      return generateCollectionSheet(Number(routeId), date, freq);
    },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['daily-summary'] });
      setSheetId(s.id);
    },
  });

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Collections</h1>
          <p className="text-sm text-gray-500 mt-1">
            Daily / weekly collection sheets by route
          </p>
        </div>
        <Button variant="outline" onClick={() => setShowNewRoute(true)}>
          <i className="fas fa-plus mr-2" aria-hidden /> New route
        </Button>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label="Date" value={safeFormatDate(date)} />
        <Stat
          label="Total due"
          value={formatCurrency(summary.data?.total_due ?? 0)}
          tone="amber"
        />
        <Stat
          label="Collected"
          value={formatCurrency(summary.data?.total_collected ?? 0)}
          tone="green"
        />
        <Stat
          label="Sheets"
          value={String(summary.data?.sheets_count ?? 0)}
        />
        <Stat
          label="Entries collected"
          value={`${summary.data?.collected_count ?? 0} / ${summary.data?.entries_count ?? 0}`}
        />
      </section>

      <section className="bg-white rounded-2xl border border-gray-100 shadow p-5 space-y-3">
        <h2 className="text-lg font-semibold text-[#0b3b2f]">Generate sheet</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Route</Label>
            <select
              value={routeId}
              onChange={(e) =>
                setRouteId(e.target.value === '' ? '' : Number(e.target.value))
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">— Select —</option>
              {(routes.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.area ? ` (${r.area})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Frequency</Label>
            <select
              value={freq}
              onChange={(e) => setFreq(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <Button onClick={() => generateMut.mutate()} disabled={generateMut.isPending}>
            {generateMut.isPending ? 'Generating…' : 'Generate sheet'}
          </Button>
        </div>
        {generateMut.isError && (
          <p className="text-sm text-red-600">
            {String((generateMut.error as Error)?.message ?? generateMut.error)}
          </p>
        )}
      </section>

      {sheetId !== null && sheet.data && (
        <SheetView
          sheetId={sheetId}
          sheetData={sheet.data}
          onRefresh={() => qc.invalidateQueries({ queryKey: ['collection-sheet', sheetId] })}
          onSummaryRefresh={() => qc.invalidateQueries({ queryKey: ['daily-summary'] })}
        />
      )}

      {showNewRoute && <NewRouteModal onClose={() => setShowNewRoute(false)} />}
    </div>
  );
}

function SheetView({
  sheetId,
  sheetData,
  onRefresh,
  onSummaryRefresh,
}: {
  sheetId: number;
  sheetData: { sheet: any; entries: CollectionEntry[] };
  onRefresh: () => void;
  onSummaryRefresh: () => void;
}) {
  const qc = useQueryClient();
  const { sheet, entries } = sheetData;

  const collectMut = useMutation({
    mutationFn: ({ entryId, amount }: { entryId: number; amount: number }) =>
      markCollected(entryId, amount),
    onSuccess: () => {
      onRefresh();
      onSummaryRefresh();
    },
  });

  const submitMut = useMutation({
    mutationFn: () => submitSheet(sheetId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['collection-sheet', sheetId] });
    },
  });

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow">
      <header className="flex items-center justify-between p-5 border-b border-gray-100">
        <div>
          <h2 className="text-lg font-semibold text-[#0b3b2f]">
            Sheet — {safeFormatDate(sheet.sheet_date)} ({sheet.freq})
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Total due: {formatCurrency(sheet.total_due)} · Collected:{' '}
            {formatCurrency(sheet.total_collected)} · Status:{' '}
            <span className="capitalize">{sheet.status}</span>
          </p>
        </div>
        {sheet.status === 'open' && (
          <Button onClick={() => submitMut.mutate()} disabled={submitMut.isPending}>
            {submitMut.isPending ? 'Submitting…' : 'Submit sheet'}
          </Button>
        )}
      </header>

      <div className="p-5">
        {entries.length === 0 ? (
          <p className="text-sm text-gray-500">
            No entries on this sheet. (No active loans on this route matching the
            frequency, or no overdue installments on or before this date.)
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Loan</th>
                  <th className="py-2 px-3">Customer</th>
                  <th className="py-2 px-3">Phone</th>
                  <th className="py-2 px-3 text-right">Due</th>
                  <th className="py-2 px-3 text-right">Paid</th>
                  <th className="py-2 px-3 text-center">Collected</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <CollectionRow
                    key={e.id}
                    entry={e}
                    locked={sheet.status !== 'open'}
                    onCollect={(amount) =>
                      collectMut.mutate({ entryId: e.id, amount })
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function CollectionRow({
  entry,
  locked,
  onCollect,
}: {
  entry: CollectionEntry;
  locked: boolean;
  onCollect: (amount: number) => void;
}) {
  const [val, setVal] = useState(String(entry.amount_due));
  return (
    <tr className="border-b border-gray-100">
      <td className="py-2 px-3 font-mono text-xs">{entry.loan_no ?? `#${entry.loan_id}`}</td>
      <td className="py-2 px-3">{entry.customer_name ?? `#${entry.customer_id}`}</td>
      <td className="py-2 px-3">{entry.customer_phone ?? '—'}</td>
      <td className="py-2 px-3 text-right tabular-nums">
        {formatCurrency(entry.amount_due)}
      </td>
      <td className="py-2 px-3 text-right tabular-nums">
        {entry.is_collected ? formatCurrency(entry.amount_paid) : '—'}
      </td>
      <td className="py-2 px-3 text-center">
        {entry.is_collected ? (
          <i className="fas fa-check text-green-600" aria-hidden />
        ) : (
          '—'
        )}
      </td>
      <td className="py-2 px-3 text-right">
        {!entry.is_collected && !locked && (
          <div className="flex gap-1 justify-end items-center">
            <Input
              type="number"
              min={0}
              step={0.01}
              value={val}
              onChange={(e) => setVal(e.target.value)}
              className="h-8 w-24 text-xs"
            />
            <button
              onClick={() => onCollect(parseFloat(val || '0'))}
              className="text-[#1e5a48] hover:underline text-xs"
            >
              Collect
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

function NewRouteModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: () => createRoute(name.trim(), area.trim() || null),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['routes'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Name required.');
    mut.mutate();
  };

  return (
    <Modal title="New route" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <Label>Name *</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Area</Label>
          <Input value={area} onChange={(e) => setArea(e.target.value)} />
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

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'green' | 'amber';
}) {
  const cls =
    tone === 'green'
      ? 'text-green-700'
      : tone === 'amber'
        ? 'text-amber-700'
        : 'text-[#0b3b2f]';
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-3">
      <p className="text-xs uppercase tracking-wider text-gray-500">{label}</p>
      <p className={`text-lg font-bold mt-1 ${cls}`}>{value}</p>
    </div>
  );
}

export default Collections;
