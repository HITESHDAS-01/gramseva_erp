import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button, Input, Label } from '../components/ui/basic';
import { useAuth, type LoginResult } from '../lib/AuthContext';
import { branding } from '../config/branding';

interface LocationState {
  from?: { pathname?: string };
}

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as LocationState | null)?.from?.pathname ?? '/';

  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Already logged in → bounce straight to where they were heading.
  useEffect(() => {
    if (user) navigate(redirectTo, { replace: true });
  }, [user, redirectTo, navigate]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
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
    navigate(redirectTo, { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f7f6] px-4">
      <div className="w-full max-w-sm bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
        <div className="bg-[#0b3b2f] text-white px-6 py-5">
          <h1 className="text-lg font-semibold">{branding.orgName}</h1>
          {branding.orgNameNative && (
            <p className="text-sm text-white/80 mt-0.5">{branding.orgNameNative}</p>
          )}
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-[#1e5a48]">Sign in</h2>
            <p className="text-sm text-gray-500 mt-1">Enter your username and PIN to continue.</p>
          </div>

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
                <i className="fas fa-spinner fa-spin mr-2" aria-hidden />
                Signing in…
              </>
            ) : (
              'Sign in'
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
