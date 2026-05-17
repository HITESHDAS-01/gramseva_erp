// ===========================================================================
// Product-level defaults.
// ---------------------------------------------------------------------------
// Per-org text (name, native script, short code) lives in the SQLite settings
// table and is populated by the Setup wizard. UI should call getSettings() and
// fall back to the values here only when the DB hasn't been populated yet
// (cold boot before first-run setup completes).
//
// Colors are intentionally NOT in this file — they are repeated across ~20
// components as Tailwind arbitrary values (`bg-[#1e5a48]`, etc.). For a new
// client, do a single repo-wide find/replace on the four brand hex codes:
//   #0b3b2f  — primary darkest (header bg)
//   #1e5a48  — primary main
//   #154033  — primary hover
//   #f7b05e  — accent (CTA buttons)
// ===========================================================================

const env = import.meta.env;

export const branding = {
  orgName: env.VITE_ORG_NAME ?? 'GramSeva ERP',
  orgShort: env.VITE_ORG_SHORT ?? 'GE',
  orgNameNative: env.VITE_ORG_NAME_NATIVE ?? '',
  tagline: env.VITE_ORG_TAGLINE ?? 'Multi-mode cooperative + lender ERP',
} as const;

export const locale = {
  // Used by Intl.NumberFormat for currency rendering.
  currency: env.VITE_ORG_CURRENCY ?? 'INR',
  currencyLocale: env.VITE_ORG_CURRENCY_LOCALE ?? 'en-IN',
  // Currency symbol used in label text (₹100/mo, etc.). Intl handles the
  // actual amount formatting; this is just for static labels.
  currencySymbol: env.VITE_ORG_CURRENCY_SYMBOL ?? '₹',
} as const;
