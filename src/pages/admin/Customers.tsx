import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createCustomer,
  getCustomers,
  updateCustomer,
  type CreateCustomerInput,
  type Customer,
  type UpdateCustomerInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';
import { safeFormatDate } from '../../lib/utils';

const ID_TYPES = [
  { value: '', label: '— None —' },
  { value: 'aadhaar', label: 'Aadhaar' },
  { value: 'voter', label: 'Voter ID' },
  { value: 'pan', label: 'PAN' },
  { value: 'driving', label: 'Driving licence' },
];

interface FormState {
  name: string;
  phone: string;
  phone2: string;
  address: string;
  id_type: string;
  id_number: string;
  occupation: string;
  area: string;
  notes: string;
}

const emptyForm = (): FormState => ({
  name: '',
  phone: '',
  phone2: '',
  address: '',
  id_type: '',
  id_number: '',
  occupation: '',
  area: '',
  notes: '',
});

const fromCustomer = (c: Customer): FormState => ({
  name: c.name,
  phone: c.phone ?? '',
  phone2: c.phone2 ?? '',
  address: c.address ?? '',
  id_type: c.id_type ?? '',
  id_number: c.id_number ?? '',
  occupation: c.occupation ?? '',
  area: c.area ?? '',
  notes: c.notes ?? '',
});

export function Customers() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [area, setArea] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['customers', search, area],
    queryFn: () => getCustomers(search || undefined, area || undefined),
  });

  const createMut = useMutation({
    mutationFn: (data: CreateCustomerInput) => createCustomer(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setShowForm(false);
      setForm(emptyForm());
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateCustomerInput }) =>
      updateCustomer(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm());
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setError(null);
    setShowForm(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm(fromCustomer(c));
    setError(null);
    setShowForm(true);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError('Name is required.');
      return;
    }
    const payload = {
      name: form.name.trim(),
      phone: form.phone.trim() || null,
      phone2: form.phone2.trim() || null,
      address: form.address.trim() || null,
      id_type: form.id_type || null,
      id_number: form.id_number.trim() || null,
      occupation: form.occupation.trim() || null,
      area: form.area.trim() || null,
      notes: form.notes.trim() || null,
      performed_by: user?.id,
    };
    if (editing) {
      updateMut.mutate({ id: editing.id, data: payload as UpdateCustomerInput });
    } else {
      createMut.mutate(payload as CreateCustomerInput);
    }
  };

  const areas = useMemo(() => {
    const set = new Set<string>();
    (list.data ?? []).forEach((c) => c.area && set.add(c.area));
    return Array.from(set).sort();
  }, [list.data]);

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Customers</h1>
          <p className="text-sm text-gray-500 mt-1">
            {list.data?.length ?? 0} customer{(list.data?.length ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
        <Button onClick={openCreate}>
          <i className="fas fa-plus mr-2" aria-hidden /> New customer
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        <div className="flex gap-3 mb-4 flex-wrap">
          <Input
            id="member-search"
            placeholder="Search by name, phone, or code…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[220px]"
          />
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All areas</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No customers found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-gray-200">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Phone</th>
                  <th className="py-2 px-3">Area</th>
                  <th className="py-2 px-3">Occupation</th>
                  <th className="py-2 px-3">Joined</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((c) => (
                  <tr key={c.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-2 px-3 font-mono text-xs">{c.cust_code}</td>
                    <td className="py-2 px-3">
                      <Link to={`/customers/${c.id}`} className="text-[#1e5a48] hover:underline">
                        {c.name}
                      </Link>
                    </td>
                    <td className="py-2 px-3">{c.phone ?? '—'}</td>
                    <td className="py-2 px-3">{c.area ?? '—'}</td>
                    <td className="py-2 px-3">{c.occupation ?? '—'}</td>
                    <td className="py-2 px-3">{safeFormatDate(c.created_at)}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        onClick={() => openEdit(c)}
                        className="text-[#1e5a48] hover:underline"
                      >
                        Edit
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
        <Modal
          title={editing ? 'Edit customer' : 'New customer'}
          onClose={() => setShowForm(false)}
        >
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Field label="Name *">
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Phone">
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </Field>
              <Field label="Alternate phone">
                <Input
                  value={form.phone2}
                  onChange={(e) => setForm({ ...form, phone2: e.target.value })}
                />
              </Field>
              <Field label="Area">
                <Input
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                />
              </Field>
              <Field label="Occupation">
                <Input
                  value={form.occupation}
                  onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                />
              </Field>
              <Field label="ID type">
                <select
                  value={form.id_type}
                  onChange={(e) => setForm({ ...form, id_type: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {ID_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="ID number">
                <Input
                  value={form.id_number}
                  onChange={(e) => setForm({ ...form, id_number: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Address">
              <Input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </Field>
            <Field label="Notes">
              <Input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>
            {error && (
              <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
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
    </div>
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

export default Customers;
