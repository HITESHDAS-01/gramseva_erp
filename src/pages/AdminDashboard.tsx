import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '../lib/AuthContext';
import { branding } from '../config/branding';
import { exportBackup, getSettings } from '../lib/tauriClient';

// ── Mode-aware navigation (blueprint §10 + §32) ─────────────────

type NavItem = { path: string; label: string; icon: string } | null;

const SACCO_NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: 'fas fa-home' },
  { path: '/members', label: 'Members', icon: 'fas fa-users' },
  { path: '/transactions', label: 'Collections', icon: 'fas fa-wallet' },
  { path: '/loans', label: 'Loans', icon: 'fas fa-landmark' },
  { path: '/investments', label: 'Investments', icon: 'fas fa-chart-line' },
  { path: '/external-loans', label: 'External Loans', icon: 'fas fa-building' },
  null,
  { path: '/cashbook', label: 'Cash Book', icon: 'fas fa-book-open' },
  { path: '/expenses', label: 'Expenses', icon: 'fas fa-receipt' },
  null,
  { path: '/reports', label: 'Reports', icon: 'fas fa-chart-bar' },
  { path: '/settings', label: 'Settings', icon: 'fas fa-cog' },
];

const LENDER_NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: 'fas fa-home' },
  { path: '/customers', label: 'Customers', icon: 'fas fa-users' },
  { path: '/customer-loans', label: 'Loans', icon: 'fas fa-landmark' },
  { path: '/collections', label: 'Collections', icon: 'fas fa-wallet' },
  null,
  { path: '/cashbook', label: 'Cash Book', icon: 'fas fa-book-open' },
  { path: '/expenses', label: 'Expenses', icon: 'fas fa-receipt' },
  null,
  { path: '/reports', label: 'Reports', icon: 'fas fa-chart-bar' },
  { path: '/settings', label: 'Settings', icon: 'fas fa-cog' },
];

const FINANCER_NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: 'fas fa-home' },
  { path: '/customers', label: 'Customers', icon: 'fas fa-users' },
  { path: '/products', label: 'Products', icon: 'fas fa-box' },
  { path: '/financer-loans', label: 'EMI Loans', icon: 'fas fa-landmark' },
  { path: '/collections', label: 'Collections', icon: 'fas fa-wallet' },
  null,
  { path: '/cashbook', label: 'Cash Book', icon: 'fas fa-book-open' },
  { path: '/expenses', label: 'Expenses', icon: 'fas fa-receipt' },
  null,
  { path: '/reports', label: 'Reports', icon: 'fas fa-chart-bar' },
  { path: '/settings', label: 'Settings', icon: 'fas fa-cog' },
];

function navForMode(mode: string): NavItem[] {
  if (mode === 'lender') return LENDER_NAV;
  if (mode === 'financer') return FINANCER_NAV;
  return SACCO_NAV;
}

export function AdminDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );

  // Mode comes from the settings table — falls back to 'sacco' if missing.
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: getSettings,
  });
  const mode = settings?.business_mode ?? 'sacco';
  const navItems = useMemo(() => navForMode(mode), [mode]);
  const orgName = settings?.org_name ?? branding.orgName;

  // Auto-close drawer on route change for narrow screens.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [location.pathname]);

  // Blueprint §13 keyboard shortcuts.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Don't hijack typing inside form fields.
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'F2' && !inField) {
        e.preventDefault();
        navigate('/transactions');
      } else if (e.key === 'F3' && !inField) {
        e.preventDefault();
        document.getElementById('member-search')?.focus();
      } else if (e.key === 'F4' && !inField) {
        e.preventDefault();
        navigate('/loans');
      } else if (e.key === 'F5') {
        // Let the browser reload — but explicitly noted as a shortcut.
      } else if (e.key === 'F8' && !inField) {
        e.preventDefault();
        navigate('/reports');
      } else if (e.key.toLowerCase() === 'b' && e.ctrlKey) {
        e.preventDefault();
        void exportBackup();
      } else if (e.key === ',' && e.ctrlKey) {
        e.preventDefault();
        navigate('/settings');
      } else if (e.key === 'Escape' && !inField) {
        navigate(-1);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate]);

  const isActiveNav = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  return (
    <div className="flex h-screen bg-[#f4f7f6] font-['Roboto',sans-serif] relative">
      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/40 z-10"
          onClick={() => setSidebarOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={`fixed lg:static top-0 left-0 h-full z-20 transition-all duration-300 ease-in-out bg-[#0b3b2f] text-white flex flex-col shadow-2xl overflow-hidden lg:rounded-r-3xl ${
          sidebarOpen ? 'w-72' : 'w-0 lg:w-20'
        }`}
      >
        <div className="h-16 flex items-center px-4 shrink-0">
          <Link to="/" className="flex items-center">
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-[#0b3b2f] font-bold shadow-sm shrink-0">
              {(branding.orgShort ?? 'GS').slice(0, 2)}
            </div>
            <span
              className={`ml-3 font-bold text-lg tracking-wide whitespace-nowrap hover:text-[#f7b05e] transition-all ${
                sidebarOpen ? 'opacity-100' : 'opacity-0 lg:hidden'
              }`}
            >
              GramSeva ERP
            </span>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto sidebar-scrollbar">
          {navItems.map((item, i) =>
            item === null ? (
              <div key={`div-${i}`} className="h-px bg-white/10 my-2 mx-4" />
            ) : (
              <Link
                key={item.path}
                to={item.path}
                title={!sidebarOpen ? item.label : undefined}
                className={`flex items-center px-4 py-3 rounded-full transition-all duration-200 group ${
                  isActiveNav(item.path)
                    ? 'bg-[#1a5f4a] text-[#f7b05e] shadow-md'
                    : 'hover:bg-white/10 text-gray-300 hover:text-white'
                }`}
              >
                <i
                  className={`${item.icon} text-lg w-6 text-center shrink-0 ${
                    isActiveNav(item.path)
                      ? 'text-[#f7b05e]'
                      : 'text-gray-400 group-hover:text-white'
                  }`}
                  aria-hidden
                />
                <span
                  className={`ml-3 font-medium whitespace-nowrap transition-opacity ${
                    sidebarOpen ? 'opacity-100' : 'opacity-0 lg:hidden'
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            ),
          )}
        </nav>

        <div className="p-3 shrink-0 border-t border-white/10 space-y-1">
          <button
            onClick={() => {
              // Logout clears the session and routes to /login, where the
              // profile picker is shown. Choosing a different profile there
              // triggers an app restart with that profile's db.
              logout();
            }}
            title={!sidebarOpen ? 'Switch organisation' : undefined}
            className={`flex items-center px-4 py-3 w-full rounded-full text-gray-300 hover:bg-white/10 hover:text-white transition-all ${
              !sidebarOpen ? 'justify-center lg:justify-start' : ''
            }`}
          >
            <i className="fas fa-exchange-alt text-lg w-6 text-center shrink-0" aria-hidden />
            <span
              className={`ml-3 font-medium whitespace-nowrap transition-opacity ${
                sidebarOpen ? 'opacity-100' : 'opacity-0 lg:hidden'
              }`}
            >
              Switch organisation
            </span>
          </button>
          <button
            onClick={logout}
            title={!sidebarOpen ? 'Logout' : undefined}
            className={`flex items-center px-4 py-3 w-full rounded-full text-red-300 hover:bg-red-500/10 hover:text-red-200 transition-all ${
              !sidebarOpen ? 'justify-center lg:justify-start' : ''
            }`}
          >
            <i className="fas fa-sign-out-alt text-lg w-6 text-center shrink-0" aria-hidden />
            <span
              className={`ml-3 font-medium whitespace-nowrap transition-opacity ${
                sidebarOpen ? 'opacity-100' : 'opacity-0 lg:hidden'
              }`}
            >
              Logout
            </span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-[#0b3b2f] text-white shadow-md z-10 flex items-center justify-between px-4 lg:px-8 shrink-0">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center transition-colors focus:ring-2 focus:ring-[#f7b05e] focus:outline-none"
              aria-label="Toggle navigation"
            >
              <i className="fas fa-bars text-lg" aria-hidden />
            </button>
            <h1 className="text-xl font-bold tracking-tight hidden sm:block">{orgName}</h1>
            <span className="hidden md:inline-block text-xs uppercase tracking-wider text-white/60 px-2 py-0.5 rounded-full bg-white/10">
              {mode}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:block text-right">
              <p className="text-sm font-bold">{user?.name ?? 'Admin'}</p>
              <p className="text-xs text-gray-300 capitalize">{user?.role ?? 'admin'}</p>
            </div>
            <div className="w-10 h-10 bg-[#1a5f4a] rounded-full flex items-center justify-center text-[#f7b05e] shadow-md">
              <i className="fas fa-user-shield" aria-hidden />
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-auto p-4 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export default AdminDashboard;
