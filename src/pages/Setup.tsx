import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';

import { Button, Input, Label } from '../components/ui/basic';
import {
  createProfile,
  createUser,
  listProfiles,
  updateSetting,
} from '../lib/tauriClient';
import { cn } from '../lib/utils';

// ── Step config ──────────────────────────────────────────────────

type Step = 1 | 2 | 3;
type BusinessMode = 'sacco' | 'lender' | 'financer';

interface OrgDetails {
  org_name: string;
  org_reg_no: string;
  org_address: string;
  org_phone: string;
}

interface AdminAccount {
  username: string;
  name: string;
  pin: string;
  pinConfirm: string;
}

const MODES: { value: BusinessMode; label: string; desc: string; icon: string }[] = [
  {
    value: 'sacco',
    label: 'SACCO / Cooperative / NGO',
    desc: 'Savings groups, member collections, cooperatives',
    icon: 'fas fa-users',
  },
  {
    value: 'lender',
    label: 'Money Lender / Finance Company',
    desc: 'Personal loans, gold loans, rural lending',
    icon: 'fas fa-landmark',
  },
  {
    value: 'financer',
    label: 'Small Financer / EMI Business',
    desc: 'Electronics, furniture, vehicle EMI financing',
    icon: 'fas fa-shopping-bag',
  },
];

// ── Component ────────────────────────────────────────────────────

export default function Setup() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [org, setOrg] = useState<OrgDetails>({
    org_name: '',
    org_reg_no: '',
    org_address: '',
    org_phone: '',
  });
  const [mode, setMode] = useState<BusinessMode>('sacco');
  const [admin, setAdmin] = useState<AdminAccount>({
    username: '',
    name: '',
    pin: '',
    pinConfirm: '',
  });

  const goNext = () => {
    setError(null);
    if (step === 1) {
      if (!org.org_name.trim()) {
        setError('Organisation name is required.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
  };

  const goBack = () => {
    setError(null);
    if (step > 1) setStep((s) => (s - 1) as Step);
  };

  const finish = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    // Validate one field at a time so the message names the missing one.
    if (!admin.name.trim()) {
      setError('Your name is required.');
      return;
    }
    if (!admin.username.trim()) {
      setError('Username is required.');
      return;
    }
    if (admin.pin.length < 4) {
      setError('PIN must be at least 4 digits.');
      return;
    }
    if (admin.pin !== admin.pinConfirm) {
      setError('PINs do not match.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Persist org details + business mode (these are all idempotent UPSERTs).
      await updateSetting('org_name', org.org_name.trim());
      await updateSetting('org_reg_no', org.org_reg_no.trim());
      await updateSetting('org_address', org.org_address.trim());
      await updateSetting('org_phone', org.org_phone.trim());
      await updateSetting('business_mode', mode);

      // 2. Create the admin user.
      await createUser({
        name: admin.name.trim(),
        username: admin.username.trim(),
        pin: admin.pin,
        role: 'admin',
      });

      // 3. Flip the gate.
      await updateSetting('setup_complete', 'true');

      // 4. Register this org in the profile registry. For first-run there are
      //    no profiles yet — createProfile will reuse the current default.db.
      //    If a profile already exists (e.g. the user is re-running setup on a
      //    fresh per-profile db after clicking "Create new org" on Login),
      //    skip — the profile is already registered.
      const existing = await listProfiles();
      const alreadyRegistered = existing.some((p) => p.is_active);
      if (!alreadyRegistered) {
        try {
          await createProfile(org.org_name.trim());
        } catch (e) {
          // Non-fatal: the user can still log in. We just won't have a registry
          // entry, which means the picker UI in Login will show "no profiles"
          // and redirect them back here. Show the error.
          throw e;
        }
      }

      // 5. Invalidate the SetupGate + profile queries so the next render
      //    re-checks fresh state instead of using initial-mount values.
      await qc.invalidateQueries({ queryKey: ['setup-complete'] });
      await qc.invalidateQueries({ queryKey: ['profiles'] });

      navigate('/login', { replace: true });
    } catch (e: unknown) {
      const msg = typeof e === 'string' ? e : e instanceof Error ? e.message : 'Setup failed';
      setError(msg);
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7f6] py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
        <div className="bg-[#0b3b2f] text-white px-6 py-5">
          <h1 className="text-lg font-semibold">First-time Setup</h1>
          <p className="text-sm text-white/80 mt-0.5">
            Get your GramSeva ERP ready in three steps.
          </p>
        </div>

        <StepBar step={step} />

        <form
          onSubmit={step === 3 ? finish : (e) => e.preventDefault()}
          className="p-6 space-y-5"
        >
          {step === 1 && <Step1Org org={org} setOrg={setOrg} />}
          {step === 2 && <Step2Mode mode={mode} setMode={setMode} />}
          {step === 3 && <Step3Admin admin={admin} setAdmin={setAdmin} />}

          {error && (
            <div
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={goBack}
              disabled={step === 1 || submitting}
            >
              Back
            </Button>
            {step < 3 ? (
              <Button type="button" onClick={goNext}>
                Next
              </Button>
            ) : (
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin mr-2" aria-hidden />
                    Finishing setup…
                  </>
                ) : (
                  'Finish setup'
                )}
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Sub-views ────────────────────────────────────────────────────

function StepBar({ step }: { step: Step }) {
  const labels = ['Organisation', 'Business mode', 'Admin account'];
  return (
    <ol className="flex items-stretch border-b border-gray-200 bg-gray-50">
      {labels.map((label, i) => {
        const n = (i + 1) as Step;
        const active = step === n;
        const done = step > n;
        return (
          <li
            key={label}
            className={cn(
              'flex-1 px-4 py-3 text-sm flex items-center gap-2 border-r border-gray-200 last:border-r-0',
              active && 'bg-white text-[#1e5a48] font-semibold',
              done && 'text-gray-500',
              !active && !done && 'text-gray-400',
            )}
          >
            <span
              className={cn(
                'w-6 h-6 inline-flex items-center justify-center rounded-full text-xs',
                active && 'bg-[#1e5a48] text-white',
                done && 'bg-[#1e5a48]/20 text-[#1e5a48]',
                !active && !done && 'bg-gray-200 text-gray-500',
              )}
            >
              {done ? <i className="fas fa-check" aria-hidden /> : n}
            </span>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Step1Org({
  org,
  setOrg,
}: {
  org: OrgDetails;
  setOrg: Dispatch<SetStateAction<OrgDetails>>;
}) {
  const bind =
    (k: keyof OrgDetails) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setOrg((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[#1e5a48]">Organisation details</h2>
        <p className="text-sm text-gray-500 mt-1">
          These show up on receipts, statements, and PDF reports. You can change them later.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="org_name">Organisation name *</Label>
        <Input id="org_name" value={org.org_name} onChange={bind('org_name')} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="org_reg_no">Registration number</Label>
          <Input id="org_reg_no" value={org.org_reg_no} onChange={bind('org_reg_no')} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="org_phone">Phone</Label>
          <Input id="org_phone" value={org.org_phone} onChange={bind('org_phone')} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="org_address">Address</Label>
        <textarea
          id="org_address"
          rows={2}
          value={org.org_address}
          onChange={bind('org_address')}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
      </div>
    </div>
  );
}

function Step2Mode({
  mode,
  setMode,
}: {
  mode: BusinessMode;
  setMode: (m: BusinessMode) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[#1e5a48]">What's your business?</h2>
        <p className="text-sm text-gray-500 mt-1">
          This switches sidebar, terminology and report templates. You can change it later
          in Settings, though some terminology will change app-wide.
        </p>
      </div>

      <div className="space-y-3">
        {MODES.map((m) => {
          const selected = mode === m.value;
          return (
            <label
              key={m.value}
              className={cn(
                'flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors',
                selected
                  ? 'border-[#1e5a48] bg-[#1e5a48]/5 ring-1 ring-[#1e5a48]'
                  : 'border-gray-200 hover:border-gray-300 bg-white',
              )}
            >
              <input
                type="radio"
                name="mode"
                value={m.value}
                checked={selected}
                onChange={() => setMode(m.value)}
                className="mt-1 accent-[#1e5a48]"
              />
              <i
                className={cn(
                  m.icon,
                  'text-xl mt-0.5',
                  selected ? 'text-[#1e5a48]' : 'text-gray-400',
                )}
                aria-hidden
              />
              <div>
                <div className="font-medium text-gray-900">{m.label}</div>
                <div className="text-sm text-gray-500 mt-0.5">{m.desc}</div>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function Step3Admin({
  admin,
  setAdmin,
}: {
  admin: AdminAccount;
  setAdmin: Dispatch<SetStateAction<AdminAccount>>;
}) {
  const bind =
    (k: keyof AdminAccount) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setAdmin((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[#1e5a48]">Create admin account</h2>
        <p className="text-sm text-gray-500 mt-1">
          This is the master account. Make sure you remember the PIN — it can't be
          recovered without admin access.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="admin_name">Your name *</Label>
          <Input
            id="admin_name"
            value={admin.name}
            onChange={bind('name')}
            autoComplete="name"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="admin_username">Username *</Label>
          <Input
            id="admin_username"
            value={admin.username}
            onChange={bind('username')}
            autoComplete="username"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="admin_pin">PIN (min 4 digits) *</Label>
          <Input
            id="admin_pin"
            type="password"
            inputMode="numeric"
            value={admin.pin}
            onChange={bind('pin')}
            autoComplete="new-password"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="admin_pin_confirm">Confirm PIN *</Label>
          <Input
            id="admin_pin_confirm"
            type="password"
            inputMode="numeric"
            value={admin.pinConfirm}
            onChange={bind('pinConfirm')}
            autoComplete="new-password"
          />
        </div>
      </div>
    </div>
  );
}
