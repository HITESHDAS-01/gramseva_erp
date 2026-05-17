import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createMember,
  deleteMember,
  getMembers,
  importMembersCsv,
  updateMember,
  type CreateMemberInput,
  type Member,
  type UpdateMemberInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

const CSV_HEADER = 'member_code,name,phone,category,join_date,savings_term_months,fixed_monthly_amount';

interface FormState {
  member_code: string;
  name: string;
  phone: string;
  category: string;
  join_date: string;
  savings_term_months: string;
  fixed_monthly_amount: string;
}

function emptyForm(): FormState {
  return {
    member_code: '',
    name: '',
    phone: '',
    category: '',
    join_date: new Date().toISOString().slice(0, 10),
    savings_term_months: '24',
    fixed_monthly_amount: '0',
  };
}

function fromMember(m: Member): FormState {
  return {
    member_code: m.member_code,
    name: m.name,
    phone: m.phone ?? '',
    category: m.category ?? '',
    join_date: m.join_date,
    savings_term_months: String(m.savings_term_months),
    fixed_monthly_amount: String(m.fixed_monthly_amount),
  };
}

export function Members() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<Member | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());

  const list = useQuery({
    queryKey: ['members', search, category],
    queryFn: () => getMembers(search || undefined, category || undefined),
  });

  const createMut = useMutation({
    mutationFn: (data: CreateMemberInput) => createMember(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['members'] });
      setShowForm(false);
      setForm(emptyForm());
    },
    onError: (e: unknown) =>
      setFormError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Create failed'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateMemberInput }) =>
      updateMember(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['members'] });
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm());
    },
    onError: (e: unknown) =>
      setFormError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Update failed'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteMember(id, user?.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['members'] }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (m: Member) => {
    setEditing(m);
    setForm(fromMember(m));
    setFormError(null);
    setShowForm(true);
  };

  const submitForm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    if (!form.member_code.trim() || !form.name.trim()) {
      setFormError('Member code and name are required.');
      return;
    }
    const payload = {
      member_code: form.member_code.trim(),
      name: form.name.trim(),
      phone: form.phone.trim() || null,
      category: form.category.trim() || null,
      join_date: form.join_date,
      savings_term_months: parseInt(form.savings_term_months || '24', 10),
      fixed_monthly_amount: parseFloat(form.fixed_monthly_amount || '0'),
      performed_by: user?.id,
    };
    if (editing) {
      updateMut.mutate({ id: editing.id, data: payload as UpdateMemberInput });
    } else {
      createMut.mutate(payload as CreateMemberInput);
    }
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    (list.data ?? []).forEach((m) => m.category && set.add(m.category));
    return Array.from(set).sort();
  }, [list.data]);

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Members</h1>
          <p className="text-sm text-gray-500 mt-1">
            {list.data?.length ?? 0} member{(list.data?.length ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowImport(true)}>
            <i className="fas fa-file-csv mr-2" aria-hidden /> Import CSV
          </Button>
          <Button onClick={openCreate}>
            <i className="fas fa-plus mr-2" aria-hidden /> New member
          </Button>
        </div>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        <div className="flex gap-3 mb-4 flex-wrap">
          <Input
            id="member-search"
            placeholder="Search by name or member code…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[200px]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {list.isLoading ? (
          <div className="py-12 text-center text-gray-400">
            <i className="fas fa-spinner fa-spin text-2xl" aria-hidden />
          </div>
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load members.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No members found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Phone</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Joined</th>
                  <th className="py-2 px-3 text-right">Fixed/mo</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((m) => (
                  <tr key={m.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-2 px-3 font-mono text-xs">{m.member_code}</td>
                    <td className="py-2 px-3">
                      <Link to={`/members/${m.id}`} className="text-[#1e5a48] hover:underline">
                        {m.name}
                      </Link>
                      {m.is_active === 0 && (
                        <span className="ml-2 text-xs text-red-600">(inactive)</span>
                      )}
                    </td>
                    <td className="py-2 px-3">{m.phone ?? '—'}</td>
                    <td className="py-2 px-3">{m.category ?? '—'}</td>
                    <td className="py-2 px-3">{safeFormatDate(m.join_date)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {formatCurrency(m.fixed_monthly_amount)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        onClick={() => openEdit(m)}
                        className="text-[#1e5a48] hover:underline mr-3"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete member ${m.member_code}?`)) deleteMut.mutate(m.id);
                        }}
                        className="text-red-600 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <Modal title={editing ? 'Edit member' : 'New member'} onClose={() => setShowForm(false)}>
          <form onSubmit={submitForm} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Field label="Member code *">
                <Input
                  value={form.member_code}
                  onChange={(e) => setForm({ ...form, member_code: e.target.value })}
                  disabled={!!editing}
                />
              </Field>
              <Field label="Name *">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Phone">
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </Field>
              <Field label="Category">
                <Input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </Field>
              <Field label="Join date *">
                <Input
                  type="date"
                  value={form.join_date}
                  onChange={(e) => setForm({ ...form, join_date: e.target.value })}
                />
              </Field>
              <Field label="Savings term (months)">
                <Input
                  type="number"
                  min={1}
                  value={form.savings_term_months}
                  onChange={(e) => setForm({ ...form, savings_term_months: e.target.value })}
                />
              </Field>
              <Field label="Fixed monthly amount">
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.fixed_monthly_amount}
                  onChange={(e) => setForm({ ...form, fixed_monthly_amount: e.target.value })}
                />
              </Field>
            </div>
            {formError && (
              <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {formError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMut.isPending || updateMut.isPending}>
                {editing ? 'Save' : 'Create'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {showImport && (
        <ImportCsvModal
          onClose={() => setShowImport(false)}
          onDone={() => qc.invalidateQueries({ queryKey: ['members'] })}
          performedBy={user?.id}
        />
      )}
    </div>
  );
}

// ── Inline CSV import ────────────────────────────────────────────
// The original MemberImportModal is heavily Supabase-coupled and will be
// ported separately. This is a minimal pasteboard-based importer that exercises
// the import_members_csv Tauri command end-to-end.

function ImportCsvModal({
  onClose,
  onDone,
  performedBy,
}: {
  onClose: () => void;
  onDone: () => void;
  performedBy?: number;
}) {
  const [text, setText] = useState(`${CSV_HEADER}\n`);
  const [result, setResult] = useState<{ success_count: number; error_count: number; errors: string[] } | null>(
    null,
  );

  const importMut = useMutation({
    mutationFn: () => importMembersCsv(text, performedBy),
    onSuccess: (r) => {
      setResult(r);
      onDone();
    },
  });

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setText(await f.text());
  };

  return (
    <Modal title="Import members from CSV" onClose={onClose}>
      <p className="text-sm text-gray-600 mb-3">
        Expected header (first line):
        <br />
        <code className="text-xs bg-gray-100 rounded px-1.5 py-0.5">{CSV_HEADER}</code>
      </p>
      <input type="file" accept=".csv,text/csv" onChange={handleFile} className="text-sm mb-3" />
      <textarea
        rows={10}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full text-xs font-mono border border-gray-200 rounded-md p-2"
      />
      {result && (
        <div className="mt-3 text-sm">
          <p className="text-green-700">{result.success_count} imported.</p>
          {result.error_count > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-red-700">
                {result.error_count} errors
              </summary>
              <ul className="mt-2 text-xs text-red-600 space-y-0.5 max-h-40 overflow-y-auto">
                {result.errors.map((er, i) => (
                  <li key={i}>{er}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2 pt-4">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={() => importMut.mutate()} disabled={importMut.isPending}>
          {importMut.isPending ? 'Importing…' : 'Import'}
        </Button>
      </div>
    </Modal>
  );
}

// ── Layout primitives ────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 bg-black/40 z-30 flex items-center justify-center px-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0b3b2f] text-white px-5 py-3 rounded-t-2xl">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="w-8 h-8 rounded-full hover:bg-white/10">
            <i className="fas fa-times" aria-hidden />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export default Members;
