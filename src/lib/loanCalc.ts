// Loan / EMI calculators.
//
// Mirrors the Rust schedule generator in src-tauri/src/commands/loans.rs so the
// UI can preview an EMI schedule before the user actually disburses a loan
// (after disbursement the canonical schedule lives in `loan_schedule`).
//
// Blueprint sources: §12 (SACCO flat/reducing + penalty), §26 (lender additions).

export interface EMIRow {
  emiNo: number;
  dueDate: Date;
  principal: number;
  interest: number;
  totalEmi: number;
  balance: number;
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

// ── Flat rate ─────────────────────────────────────────────────────
// Most common in rural cooperatives — interest is computed on the original
// principal for every EMI, never on the reducing balance.
export function generateFlatRateSchedule(
  principal: number,
  annualRate: number,
  tenureMonths: number,
  startDate: Date,
): EMIRow[] {
  const monthlyInterest = (principal * annualRate) / 100 / 12;
  const monthlyPrincipal = principal / tenureMonths;
  const emi = monthlyPrincipal + monthlyInterest;
  return Array.from({ length: tenureMonths }, (_, i) => ({
    emiNo: i + 1,
    dueDate: addMonths(startDate, i + 1),
    principal: monthlyPrincipal,
    interest: monthlyInterest,
    totalEmi: emi,
    balance: Math.max(0, principal - monthlyPrincipal * (i + 1)),
  }));
}

// ── Reducing balance ──────────────────────────────────────────────
// Standard bank EMI. Total payment per month stays constant; interest portion
// shrinks and principal portion grows as the balance reduces.
export function generateReducingBalanceSchedule(
  principal: number,
  annualRate: number,
  tenureMonths: number,
  startDate: Date,
): EMIRow[] {
  const r = annualRate / 100 / 12;
  // Edge case: a zero-interest loan reduces to equal principal repayments.
  if (r === 0) {
    return generateFlatRateSchedule(principal, 0, tenureMonths, startDate);
  }
  const emi =
    (principal * r * Math.pow(1 + r, tenureMonths)) /
    (Math.pow(1 + r, tenureMonths) - 1);
  let balance = principal;
  return Array.from({ length: tenureMonths }, (_, i) => {
    const interest = balance * r;
    const principalPaid = emi - interest;
    balance -= principalPaid;
    return {
      emiNo: i + 1,
      dueDate: addMonths(startDate, i + 1),
      principal: principalPaid,
      interest,
      totalEmi: emi,
      balance: Math.max(0, balance),
    };
  });
}

// ── Penalty (savings collection) ──────────────────────────────────
// If the payment lands within the grace window after the due day, no penalty.
// Otherwise a flat percentage of the installment amount.
export function calculatePenalty(
  amount: number,
  dueDay: number,
  paymentDate: Date,
  graceDays: number,
  penaltyPercent: number,
): number {
  const day = paymentDate.getDate();
  if (day <= dueDay + graceDays) return 0;
  return (amount * penaltyPercent) / 100;
}

// ── Compound penal interest (overdue loans) ───────────────────────
// Penalty compounds monthly on outstanding for `overdueMonths`.
//   penal = outstanding × ((1 + rate/100)^months − 1)
export function calculateCompoundPenalInterest(
  outstandingAmount: number,
  penalRateMonthly: number, // e.g. 2 for 2% / month
  overdueMonths: number,
): number {
  if (overdueMonths <= 0) return 0;
  return outstandingAmount * (Math.pow(1 + penalRateMonthly / 100, overdueMonths) - 1);
}

// ── Simple daily interest (overdue accruals) ──────────────────────
// Used for short-term lender penal interest where you want a per-day accrual.
//   penal = outstanding × annualRate × overdueDays / (100 × 365)
export function calculateSimpleDailyInterest(
  outstanding: number,
  annualRate: number,
  overdueDays: number,
): number {
  if (overdueDays <= 0) return 0;
  return (outstanding * annualRate * overdueDays) / (100 * 365);
}
