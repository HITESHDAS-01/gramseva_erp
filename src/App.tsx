import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import {
  Navigate,
  Outlet,
  useLocation,
  type RouteObject,
} from 'react-router-dom';

import { AuthProvider, useAuth } from './lib/AuthContext';
import { isSetupComplete } from './lib/tauriClient';
import Login from './pages/Login';
import Setup from './pages/Setup';

// Admin pages are still being ported off Supabase — code-split them so the
// login + setup screens can render even while the admin bundle is rebuilding.
const AdminDashboard = lazy(() =>
  import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const AdminHome = lazy(() =>
  import('./pages/AdminHome').then((m) => ({ default: m.AdminHome })),
);
const Members = lazy(() => import('./pages/admin/Members').then((m) => ({ default: m.Members })));
const MemberProfile = lazy(() =>
  import('./pages/admin/MemberProfile').then((m) => ({ default: m.MemberProfile })),
);
const Transactions = lazy(() =>
  import('./pages/admin/Transactions').then((m) => ({ default: m.Transactions })),
);
const Loans = lazy(() => import('./pages/admin/Loans').then((m) => ({ default: m.Loans })));
const ExternalLoans = lazy(() =>
  import('./pages/admin/ExternalLoans').then((m) => ({ default: m.ExternalLoans })),
);
const Investments = lazy(() =>
  import('./pages/admin/Investments').then((m) => ({ default: m.Investments })),
);
const Reports = lazy(() => import('./pages/admin/Reports').then((m) => ({ default: m.Reports })));
const Settings = lazy(() =>
  import('./pages/admin/Settings').then((m) => ({ default: m.Settings })),
);
const CashBook = lazy(() =>
  import('./pages/admin/CashBook').then((m) => ({ default: m.CashBook })),
);
const Expenses = lazy(() =>
  import('./pages/admin/Expenses').then((m) => ({ default: m.Expenses })),
);
const Customers = lazy(() =>
  import('./pages/admin/Customers').then((m) => ({ default: m.Customers })),
);
const CustomerProfile = lazy(() =>
  import('./pages/admin/CustomerProfile').then((m) => ({ default: m.CustomerProfile })),
);
const CustomerLoans = lazy(() =>
  import('./pages/admin/CustomerLoans').then((m) => ({ default: m.CustomerLoans })),
);
const Products = lazy(() =>
  import('./pages/admin/Products').then((m) => ({ default: m.Products })),
);
const FinancerLoans = lazy(() =>
  import('./pages/admin/FinancerLoans').then((m) => ({ default: m.FinancerLoans })),
);
const Collections = lazy(() =>
  import('./pages/admin/Collections').then((m) => ({ default: m.Collections })),
);

// ── Helpers ──────────────────────────────────────────────────────

function FullPageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f7f6] text-[#1e5a48]">
      <i className="fas fa-spinner fa-spin text-3xl" aria-hidden />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/**
 * One-time setup gate. Runs `isSetupComplete()` on mount; redirects to /setup
 * until the wizard has been finished. /setup itself is exempt so the wizard
 * can render.
 */
function SetupGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    isSetupComplete()
      .then((ok) => {
        if (!cancelled) setReady(ok);
      })
      .catch(() => {
        if (!cancelled) setReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (ready === null) return <FullPageLoader />;
  if (!ready && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }
  if (ready && location.pathname === '/setup') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <>{children}</>;
}

/**
 * Root layout — wraps the entire tree in AuthProvider (which needs to be inside
 * the router so it can call useNavigate from `logout`) and gates everything
 * behind the first-run setup check.
 */
function RootLayout() {
  return (
    <AuthProvider>
      <SetupGate>
        <Suspense fallback={<FullPageLoader />}>
          <Outlet />
        </Suspense>
      </SetupGate>
    </AuthProvider>
  );
}

// ── Route table (blueprint §8 + §10 sidebar) ─────────────────────

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { path: '/login', element: <Login /> },
      { path: '/setup', element: <Setup /> },
      {
        path: '/',
        element: (
          <RequireAuth>
            <AdminDashboard />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <AdminHome /> },
          { path: 'members', element: <Members /> },
          { path: 'members/:id', element: <MemberProfile /> },
          { path: 'transactions', element: <Transactions /> },
          { path: 'loans', element: <Loans /> },
          { path: 'external-loans', element: <ExternalLoans /> },
          { path: 'investments', element: <Investments /> },
          { path: 'cashbook', element: <CashBook /> },
          { path: 'expenses', element: <Expenses /> },
          { path: 'reports', element: <Reports /> },
          { path: 'settings', element: <Settings /> },
          // Lender + Financer mode pages
          { path: 'customers', element: <Customers /> },
          { path: 'customers/:id', element: <CustomerProfile /> },
          { path: 'customer-loans', element: <CustomerLoans /> },
          { path: 'products', element: <Products /> },
          { path: 'financer-loans', element: <FinancerLoans /> },
          { path: 'collections', element: <Collections /> },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];

// Default export retained for parity with the previous file shape; main.tsx
// uses `routes` directly through createBrowserRouter.
export default function App() {
  return null;
}
