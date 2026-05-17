import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Input, Label } from '../components/ui/basic';
import { useAuth, type LoginResult } from '../lib/AuthContext';
import { branding } from '../config/branding';
import {
  createProfile,
  getSettings,
  listProfiles,
  switchProfile,
  type Profile,
} from '../lib/tauriClient';
import { safeFormatDate } from '../lib/utils';

interface LocationState {
  from?: { pathname?: string };
}

type Mode = 'picker' | 'create';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const redirectTo = (location.state as LocationState | null)?.from?.pathname ?? '/';

  const profiles = useQuery({ queryKey: ['profiles'], queryFn: listProfiles });
  const settings = useQuery({ queryKey: ['settings'], queryFn: getSettings });

  const [mode, setMode] = useState<Mode>('picker');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');

  // Default-select the active profile once profiles load. This is the profile
  // whose db is currently open — typing PIN here doesn't need a restart.
  const activeProfile = useMemo(
    () => (profiles.data ?? []).find((p) => p.is_active) ?? null,
    [profiles.data],
  );

  useEffect(() => {
    if (selectedId === null && activeProfile) {
      setSelectedId(activeProfile.id);
    }
  }, [activeProfile, selectedId]);

  // If there are no profiles at all, this is a first-run — send to /setup.
  useEffect(() => {
    if (profiles.data && profiles.data.length === 0) {
      navigate('/setup', { replace: true });
    }
  }, [profiles.data, navigate]);

  // Already authed → bounce out of login.
  useEffect(() => {
    if (user) navigate(redirectTo, { replace: true });
  }, [user, redirectTo, navigate]);

  const switchMut = useMutation({
    mutationFn: (id: string) => switchProfile(id),
    // switchProfile triggers app.restart(); the promise rejection on disconnect
    // is expected. We swallow it — the user sees the app reload.
    onError: () => {},
  });

  const createMut = useMutation({
    mutationFn: (name: string) => createProfile(name),
    onSuccess: async (p) => {
      // After registering the new profile, activate it. switch_profile
      // restarts the app; SetupGate sees no setup_complete in the fresh db and
      // routes to /setup automatically.
      try {
        await switchProfile(p.id);
      } catch {
        /* app restarting */
      }
    },
    onError: (e: unknown) =>
      setError(typeof e === 'string' ? e : (e as Error)?.message ?? 'Failed to create org'),
  });

  const handleCardClick = async (p: Profile) => {
    setError(null);
    setSelectedId(p.id);
    setPin('');
    if (!p.is_active) {
      // Switching to a different profile → restart the app. The PIN form will
      // re-render after restart with the new profile active.
      try {
        await switchMut.mutateAsync(p.id);
      } catch {
        /* restart */
      }
    }
  };

  const onSignIn = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !pin) {
      setError('Username and PIN are required.');
      return;
    }
    setSubmitting(true);
    const result: LoginResult = await login(username.trim(), pin);
    setSubmitting(false);
    if ('error' in result) {
      setError(result.error);
      setPin('');
      return;
    }
    qc.invalidateQueries({ queryKey: ['profiles'] }); // refresh last_used
    navigate(redirectTo, { replace: true });
  };

  const onCreateOrg = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!newOrgName.trim()) {
      setError('Organisation name is required.');
      return;
    }
    createMut.mutate(newOrgName.trim());
  };

  const productName = settings.data?.org_name?.trim() || branding.orgName;
  const activeOrgName = activeProfile?.name ?? productName;

  if (profiles.isLoading) {
    return <FullScreenSpinner />;
  }

  if (profiles.isError) {
    return (
      <FullScreenShell title="Sign in">
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          Could not load profiles: {String((profiles.error as Error)?.message ?? profiles.error)}
        </p>
      </FullScreenShell>
    );
  }

  return (
    <FullScreenShell title={mode === 'create' ? 'New organisation' : 'Sign in'}>
      {mode === 'picker' ? (
        <>
          <div>
            <p className="text-sm text-gray-500">
              {(profiles.data ?? []).length === 1
                ? 'Organisation'
                : 'Choose an organisation'}
            </p>
            <ul className="space-y-2 mt-2">
              {(profiles.data ?? []).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => handleCardClick(p)}
                    disabled={switchMut.isPending}
                    className={`w-full text-left px-4 py-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                      selectedId === p.id
                        ? 'border-[#1e5a48] bg-[#1e5a48]/5 ring-1 ring-[#1e5a48]'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">{p.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Last used {safeFormatDate(p.last_used, 'dd MMM yyyy HH:mm')}
                      </p>
                    </div>
                    {p.is_active && (
                      <span className="text-xs uppercase tracking-wider text-[#1e5a48] font-semibold shrink-0">
                        Active
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {switchMut.isPending && (
              <p className="text-xs text-gray-500 mt-2">
                <i className="fas fa-spinner fa-spin mr-1" aria-hidden /> Switching org…
              </p>
            )}
          </div>

          {selectedId && activeProfile?.id === selectedId && (
            <form onSubmit={onSignIn} className="space-y-3 pt-4 border-t border-gray-100">
              <p className="text-sm text-gray-600">
                Signing in to{' '}
                <span className="font-semibold text-[#0b3b2f]">{activeOrgName}</span>
              </p>
              <div className="space-y-2">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pin">PIN</Label>
                <Input
                  id="pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  disabled={submitting}
                />
              </div>
              {error && (
                <div
                  role="alert"
                  className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                >
                  {error}
                </div>
              )}
              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin mr-2" aria-hidden /> Signing in…
                  </>
                ) : (
                  'Sign in'
                )}
              </Button>
            </form>
          )}

          <div className="pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError(null);
                setNewOrgName('');
              }}
              className="text-sm text-[#1e5a48] hover:underline"
            >
              <i className="fas fa-plus mr-1" aria-hidden /> Create new organisation
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={onCreateOrg} className="space-y-3">
          <p className="text-sm text-gray-500">
            A new database will be created for this organisation. After creation
            you'll be guided through first-time setup.
          </p>
          <div className="space-y-2">
            <Label htmlFor="new_org">Organisation name *</Label>
            <Input
              id="new_org"
              autoFocus
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              disabled={createMut.isPending}
            />
          </div>
          {error && (
            <div
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
            >
              {error}
            </div>
          )}
          <div className="flex justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMode('picker')}
              disabled={createMut.isPending}
            >
              Back
            </Button>
            <Button type="submit" disabled={createMut.isPending}>
              {createMut.isPending ? (
                <>
                  <i className="fas fa-spinner fa-spin mr-2" aria-hidden /> Creating…
                </>
              ) : (
                'Create'
              )}
            </Button>
          </div>
        </form>
      )}
    </FullScreenShell>
  );
}

function FullScreenShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f7f6] px-4 py-6">
      <div className="w-full max-w-md bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
        <div className="bg-[#0b3b2f] text-white px-6 py-5">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-white/80 mt-0.5">GramSeva ERP</p>
        </div>
        <div className="p-6 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function FullScreenSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f7f6] text-[#1e5a48]">
      <i className="fas fa-spinner fa-spin text-3xl" aria-hidden />
    </div>
  );
}
