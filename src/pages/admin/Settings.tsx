import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  changePin,
  createUser,
  exportBackup,
  getAppVersion,
  getSettings,
  importBackup,
  listUsers,
  toggleUserActive,
  updateSetting,
  type CreateUserInput,
  type User,
} from '../../lib/tauriClient';
import { Button, Input, Label } from '../../components/ui/basic';
import { useAuth } from '../../lib/AuthContext';
import { Modal } from './Members';

const ORG_FIELDS: { key: string; label: string }[] = [
  { key: 'org_name', label: 'Organisation name' },
  { key: 'org_reg_no', label: 'Registration number' },
  { key: 'org_address', label: 'Address' },
  { key: 'org_phone', label: 'Phone' },
  { key: 'currency_symbol', label: 'Currency symbol' },
];

const RULE_FIELDS: { key: string; label: string }[] = [
  { key: 'grace_period_days', label: 'Grace period (days)' },
  { key: 'penalty_percent', label: 'Penalty %' },
  { key: 'savings_multiplier', label: 'Savings multiplier (loan eligibility)' },
  { key: 'financial_year_start', label: 'FY start month (01–12)' },
];

const MODE_FIELDS: { key: string; label: string; options?: string[] }[] = [
  { key: 'business_mode', label: 'Business mode', options: ['sacco', 'lender', 'financer'] },
  {
    key: 'default_collection_freq',
    label: 'Default collection frequency',
    options: ['daily', 'weekly', 'monthly'],
  },
  {
    key: 'default_interest_type',
    label: 'Default interest type',
    options: ['flat', 'reducing', 'compound'],
  },
  { key: 'penal_interest_rate', label: 'Penal interest rate % / month' },
  { key: 'penal_interest_type', label: 'Penal type', options: ['simple', 'compound'] },
  { key: 'processing_fee_percent', label: 'Processing fee %' },
  { key: 'loan_no_prefix', label: 'Loan number prefix' },
  { key: 'cust_code_prefix', label: 'Customer code prefix' },
];

export function Settings() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-[#0b3b2f]">Settings</h1>
      </header>
      <OrgSettings />
      <RuleSettings />
      <ModeSettings />
      <UsersPanel />
      <BackupPanel />
      <AboutPanel />
    </div>
  );
}

function SettingsForm({
  title,
  fields,
}: {
  title: string;
  fields: { key: string; label: string; options?: string[] }[];
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings'], queryFn: getSettings });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (q.data) {
      const next: Record<string, string> = {};
      fields.forEach((f) => {
        next[f.key] = q.data[f.key] ?? '';
      });
      setDraft(next);
    }
  }, [q.data, fields]);

  const mut = useMutation({
    mutationFn: async () => {
      for (const f of fields) {
        await updateSetting(f.key, draft[f.key] ?? '');
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    mut.mutate();
  };

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow p-5">
      <h2 className="text-lg font-semibold text-[#0b3b2f] mb-4">{title}</h2>
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {fields.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={f.key}>{f.label}</Label>
            {f.options ? (
              <select
                id={f.key}
                value={draft[f.key] ?? ''}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                id={f.key}
                value={draft[f.key] ?? ''}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              />
            )}
          </div>
        ))}
        <div className="md:col-span-2 flex justify-end items-center gap-3 pt-2">
          {saved && <span className="text-sm text-green-700">Saved</span>}
          <Button type="submit" disabled={mut.isPending}>
            {mut.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function OrgSettings() {
  return <SettingsForm title="Organisation" fields={ORG_FIELDS} />;
}
function RuleSettings() {
  return <SettingsForm title="Collection & loan rules" fields={RULE_FIELDS} />;
}
function ModeSettings() {
  return <SettingsForm title="Business mode & defaults" fields={MODE_FIELDS} />;
}

// ── Users ────────────────────────────────────────────────────────

function UsersPanel() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ['users'], queryFn: listUsers });

  const [showCreate, setShowCreate] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const toggle = useMutation({
    mutationFn: (id: number) => toggleUserActive(id, me?.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow p-5">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-lg font-semibold text-[#0b3b2f]">Users</h2>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowPin(true)}>
            Change my PIN
          </Button>
          <Button onClick={() => setShowCreate(true)}>
            <i className="fas fa-plus mr-2" aria-hidden /> New user
          </Button>
        </div>
      </div>

      {users.isLoading ? (
        <p className="text-gray-400">Loading…</p>
      ) : (users.data ?? []).length === 0 ? (
        <p className="text-sm text-gray-500">No users.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b">
              <th className="py-2 px-3">Username</th>
              <th className="py-2 px-3">Name</th>
              <th className="py-2 px-3">Role</th>
              <th className="py-2 px-3">Active</th>
              <th className="py-2 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(users.data ?? []).map((u: User) => (
              <tr key={u.id} className="border-b border-gray-100">
                <td className="py-2 px-3 font-mono">{u.username}</td>
                <td className="py-2 px-3">{u.name}</td>
                <td className="py-2 px-3 capitalize">{u.role}</td>
                <td className="py-2 px-3">
                  {u.is_active === 1 ? (
                    <span className="text-green-600">Active</span>
                  ) : (
                    <span className="text-red-600">Disabled</span>
                  )}
                </td>
                <td className="py-2 px-3 text-right">
                  {u.id !== me?.id && (
                    <button
                      onClick={() => toggle.mutate(u.id)}
                      className="text-[#1e5a48] hover:underline"
                    >
                      {u.is_active === 1 ? 'Disable' : 'Enable'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {showCreate && <CreateUserModal onClose={() => setShowCreate(false)} performedBy={me?.id} />}
      {showPin && me && <ChangePinModal username={me.username} onClose={() => setShowPin(false)} />}
    </section>
  );
}

function CreateUserModal({
  onClose,
  performedBy,
}: {
  onClose: () => void;
  performedBy?: number;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState('staff');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: (data: CreateUserInput) => createUser(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (pin.length < 4) return setError('PIN must be at least 4 chars.');
    mut.mutate({ name, username, pin, role, performed_by: performedBy });
  };

  return (
    <Modal title="New user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Username *</Label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>PIN *</Label>
            <Input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Role *</Label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="admin">Admin</option>
              <option value="staff">Staff</option>
              <option value="agent">Agent</option>
            </select>
          </div>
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

function ChangePinModal({
  username,
  onClose,
}: {
  username: string;
  onClose: () => void;
}) {
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const mut = useMutation({
    mutationFn: () => changePin(username, oldPin, newPin),
    onSuccess: () => setDone(true),
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed'),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (newPin.length < 4) return setError('New PIN must be at least 4 chars.');
    if (newPin !== confirm) return setError('PINs do not match.');
    mut.mutate();
  };

  return (
    <Modal title="Change PIN" onClose={onClose}>
      {done ? (
        <div>
          <p className="text-green-700 mb-3">PIN changed successfully.</p>
          <Button onClick={onClose}>Close</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Current PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              value={oldPin}
              onChange={(e) => setOldPin(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>New PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Confirm new PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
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
              {mut.isPending ? 'Saving…' : 'Change PIN'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// ── Backup ───────────────────────────────────────────────────────

function BackupPanel() {
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const doExport = async () => {
    setBusy('export');
    setMessage(null);
    try {
      const ok = await exportBackup();
      setMessage(ok ? 'Backup saved.' : 'Export cancelled.');
    } catch (e) {
      setMessage(`Export failed: ${e}`);
    } finally {
      setBusy(null);
    }
  };

  const doImport = async () => {
    if (!confirm('Import will merge data into the current database. Continue?')) return;
    setBusy('import');
    setMessage(null);
    try {
      const r = await importBackup();
      if (r == null) {
        setMessage('Import cancelled.');
      } else {
        setMessage(
          `Imported: ${r.members} members, ${r.transactions} transactions, ${r.loans} loans` +
            (r.errors.length > 0 ? ` (${r.errors.length} errors)` : ''),
        );
      }
    } catch (e) {
      setMessage(`Import failed: ${e}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow p-5">
      <h2 className="text-lg font-semibold text-[#0b3b2f] mb-3">Backup & restore</h2>
      <p className="text-sm text-gray-500 mb-4">
        Backups are full-database JSON snapshots. Users export without PINs — imported
        users are created with placeholder PINs and disabled until you re-set them.
      </p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={doExport} disabled={busy !== null}>
          <i className="fas fa-download mr-2" aria-hidden /> Export backup
        </Button>
        <Button variant="outline" onClick={doImport} disabled={busy !== null}>
          <i className="fas fa-upload mr-2" aria-hidden /> Import backup
        </Button>
      </div>
      {message && <p className="text-sm text-gray-700 mt-3">{message}</p>}
    </section>
  );
}

// ── About ────────────────────────────────────────────────────────

function AboutPanel() {
  const v = useQuery({ queryKey: ['app-version'], queryFn: getAppVersion });
  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow p-5 text-sm text-gray-600">
      <p>
        <span className="font-semibold text-[#0b3b2f]">GramSeva ERP</span> v{v.data ?? '…'}
      </p>
    </section>
  );
}

export default Settings;
