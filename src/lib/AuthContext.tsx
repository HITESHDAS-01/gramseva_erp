import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';

import type { AuthUser } from './tauriClient';
import { verifyPin } from './tauriClient';

const STORAGE_KEY = 'gramseva.auth';

export type LoginResult = { ok: true } | { ok: false; error: string };

interface AuthContextValue {
  user: AuthUser | null;
  login: (username: string, pin: string) => Promise<LoginResult>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredUser(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    // Defensive: make sure the shape still matches.
    if (!parsed || typeof parsed.id !== 'number' || typeof parsed.username !== 'string') {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Session is read synchronously from sessionStorage so we never flash
  // unauthenticated UI on reload when the user is in fact logged in.
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());
  const navigate = useNavigate();

  const login = useCallback(
    async (username: string, pin: string): Promise<LoginResult> => {
      try {
        const authUser = await verifyPin(username, pin);
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
        setUser(authUser);
        return { ok: true };
      } catch (e: unknown) {
        const error =
          typeof e === 'string' ? e : e instanceof Error ? e.message : 'Login failed';
        return { ok: false, error };
      }
    },
    [],
  );

  const logout = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

export type { AuthUser };
