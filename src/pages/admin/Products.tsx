import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createProduct,
  getProducts,
  updateProduct,
  type CreateProductInput,
  type Product,
  type UpdateProductInput,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { Modal } from './Members';
import { formatCurrency, safeFormatDate } from '../../lib/utils';

const CATEGORIES = ['Electronics', 'Furniture', 'Vehicle', 'Other'];

interface FormState {
  product_code: string;
  name: string;
  brand: string;
  category: string;
  mrp: string;
  cost_price: string;
}

const emptyForm = (): FormState => ({
  product_code: '',
  name: '',
  brand: '',
  category: 'Electronics',
  mrp: '',
  cost_price: '',
});

const fromProduct = (p: Product): FormState => ({
  product_code: p.product_code,
  name: p.name,
  brand: p.brand ?? '',
  category: p.category ?? 'Other',
  mrp: p.mrp != null ? String(p.mrp) : '',
  cost_price: p.cost_price != null ? String(p.cost_price) : '',
});

export function Products() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['products', search, category],
    queryFn: () => getProducts(search || undefined, category || undefined),
  });

  const createMut = useMutation({
    mutationFn: (data: CreateProductInput) => createProduct(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      setShowForm(false);
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateProductInput }) =>
      updateProduct(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      setShowForm(false);
      setEditing(null);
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

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm(fromProduct(p));
    setError(null);
    setShowForm(true);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError('Name required.');
      return;
    }
    const payload = {
      product_code: form.product_code.trim() || null,
      name: form.name.trim(),
      brand: form.brand.trim() || null,
      category: form.category,
      mrp: form.mrp ? parseFloat(form.mrp) : null,
      cost_price: form.cost_price ? parseFloat(form.cost_price) : null,
    };
    if (editing) {
      const { product_code: _, ...rest } = payload;
      updateMut.mutate({ id: editing.id, data: rest as UpdateProductInput });
    } else {
      createMut.mutate(payload as CreateProductInput);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#0b3b2f]">Products</h1>
          <p className="text-sm text-gray-500 mt-1">Financer mode catalogue</p>
        </div>
        <Button onClick={openCreate}>
          <i className="fas fa-plus mr-2" aria-hidden /> New product
        </Button>
      </header>

      <div className="bg-white rounded-2xl border border-gray-100 shadow p-4">
        <div className="flex gap-3 mb-4 flex-wrap">
          <Input
            placeholder="Search by name, brand, or code…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[220px]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <p className="text-sm text-red-600">Failed to load.</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="py-8 text-center text-gray-500">No products yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Brand</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3 text-right">MRP</th>
                  <th className="py-2 px-3 text-right">Cost</th>
                  <th className="py-2 px-3">Added</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((p) => (
                  <tr key={p.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-mono text-xs">{p.product_code}</td>
                    <td className="py-2 px-3">{p.name}</td>
                    <td className="py-2 px-3">{p.brand ?? '—'}</td>
                    <td className="py-2 px-3">{p.category ?? '—'}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {p.mrp != null ? formatCurrency(p.mrp) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {p.cost_price != null ? formatCurrency(p.cost_price) : '—'}
                    </td>
                    <td className="py-2 px-3">{safeFormatDate(p.created_at)}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        onClick={() => openEdit(p)}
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
          title={editing ? 'Edit product' : 'New product'}
          onClose={() => setShowForm(false)}
        >
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Field label="Code (auto if blank)">
                <Input
                  value={form.product_code}
                  onChange={(e) => setForm({ ...form, product_code: e.target.value })}
                  disabled={!!editing}
                />
              </Field>
              <Field label="Name *">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Brand">
                <Input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                />
              </Field>
              <Field label="Category">
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="MRP">
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.mrp}
                  onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                />
              </Field>
              <Field label="Cost price">
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                />
              </Field>
            </div>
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

export default Products;
