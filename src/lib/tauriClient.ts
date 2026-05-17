// All Tauri invoke() wrappers for GramSeva ERP.
// Generated from src-tauri/src/commands/*.rs — keep in lockstep with Rust signatures.
//
// Argument naming: Tauri 2 converts JS camelCase → Rust snake_case automatically,
// so we use camelCase for multi-word args (e.g. `loanId` → `loan_id` in Rust).

import { invoke } from '@tauri-apps/api/core';
import { save, open } from '@tauri-apps/plugin-dialog';

// ── Shared types ─────────────────────────────────────────────────

export interface AuthUser {
  id: number;
  name: string;
  username: string;
  role: string;
}

export interface User {
  id: number;
  name: string;
  username: string;
  role: string;
  is_active: number;
  created_at: string;
}

export interface CreateUserInput {
  name: string;
  username: string;
  pin: string;
  role: string;
  performed_by?: number;
}

export interface Member {
  id: number;
  member_code: string;
  name: string;
  phone: string | null;
  photo_path: string | null;
  category: string | null;
  join_date: string;
  savings_term_months: number;
  fixed_monthly_amount: number;
  is_active: number;
  created_at: string;
}

export interface CreateMemberInput {
  member_code: string;
  name: string;
  phone?: string | null;
  photo_path?: string | null;
  category?: string | null;
  join_date: string;
  savings_term_months?: number;
  fixed_monthly_amount?: number;
  performed_by?: number;
}

export interface UpdateMemberInput {
  name?: string;
  phone?: string | null;
  photo_path?: string | null;
  category?: string | null;
  savings_term_months?: number;
  fixed_monthly_amount?: number;
  is_active?: number;
  performed_by?: number;
}

export interface Transaction {
  id: number;
  member_id: number;
  receipt_no: string;
  txn_date: string;
  amount: number;
  penalty: number;
  month_for: string;
  notes: string | null;
  recorded_by: number | null;
  created_at: string;
}

export interface PaymentInput {
  member_id: number;
  txn_date: string;
  amount: number;
  penalty: number;
  month_for: string;
  notes?: string | null;
  recorded_by?: number;
}

export interface TickRow {
  member_id: number;
  member_code: string;
  name: string;
  expected: number;
  paid: number;
  penalty: number;
  is_paid: number;
  paid_date: string | null;
  receipt_no: string | null;
}

export interface StatementLoan {
  id: number;
  loan_no: string;
  amount: number;
  interest_rate: number;
  tenure_months: number;
  disburse_date: string | null;
  status: string;
}

export interface MemberStatement {
  member: Member;
  transactions: Transaction[];
  loans: StatementLoan[];
  total_saved: number;
  total_penalty: number;
}

export interface ImportMembersResult {
  success_count: number;
  error_count: number;
  errors: string[];
}

export interface Loan {
  id: number;
  member_id: number;
  loan_no: string;
  amount: number;
  interest_rate: number;
  tenure_months: number;
  disburse_date: string | null;
  status: string;
  guarantor1_id: number | null;
  guarantor2_id: number | null;
  collateral_desc: string | null;
  notes: string | null;
  approved_by: number | null;
  created_at: string;
}

export interface ScheduleRow {
  id: number;
  loan_id: number;
  emi_no: number;
  due_date: string;
  principal: number;
  interest: number;
  total_emi: number;
  is_paid: number;
}

export interface Repayment {
  id: number;
  loan_id: number;
  receipt_no: string;
  repay_date: string;
  principal_paid: number;
  interest_paid: number;
  notes: string | null;
  recorded_by: number | null;
  created_at: string;
}

export interface LoanDetail {
  loan: Loan;
  schedule: ScheduleRow[];
  repayments: Repayment[];
  principal_paid: number;
  interest_paid: number;
  principal_outstanding: number;
}

export interface CreateLoanInput {
  member_id: number;
  amount: number;
  interest_rate: number;
  tenure_months: number;
  guarantor1_id?: number | null;
  guarantor2_id?: number | null;
  collateral_desc?: string | null;
  notes?: string | null;
  performed_by?: number;
}

export interface RepaymentInput {
  loan_id: number;
  repay_date: string;
  principal_paid: number;
  interest_paid: number;
  notes?: string | null;
  recorded_by?: number;
}

export interface EligibilityResult {
  eligible: boolean;
  member_id: number;
  requested: number;
  total_savings: number;
  max_loan: number;
  savings_multiplier: number;
  reason: string | null;
}

export interface Account {
  id: number;
  name: string;
  type: string;
  account_no: string | null;
  opening_bal: number;
  is_active: number;
  created_at: string;
}

export interface CashEntry {
  id: number;
  entry_date: string;
  account_id: number;
  type: string;
  amount: number;
  category: string;
  ref_id: number | null;
  ref_type: string | null;
  narration: string;
  recorded_by: number | null;
  created_at: string;
  running_balance?: number;
}

export interface CreateAccountInput {
  name: string;
  type: string;
  account_no?: string | null;
  opening_bal?: number;
}

export interface Expense {
  id: number;
  expense_date: string;
  category_id: number;
  amount: number;
  paid_from: number;
  description: string | null;
  receipt_no: string | null;
  recorded_by: number | null;
  created_at: string;
}

export interface CreateExpenseInput {
  expense_date: string;
  category_id: number;
  amount: number;
  paid_from: number;
  description?: string | null;
  receipt_no?: string | null;
  recorded_by?: number;
}

export interface ExpenseCategory {
  id: number;
  name: string;
}

export interface Investment {
  id: number;
  type: string;
  description: string;
  invested_amount: number;
  expected_return: number | null;
  start_date: string;
  maturity_date: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface CreateInvestmentInput {
  type: string;
  description: string;
  invested_amount: number;
  expected_return?: number | null;
  start_date: string;
  maturity_date?: string | null;
  notes?: string | null;
  performed_by?: number;
}

export interface InvestmentReturn {
  id: number;
  investment_id: number;
  return_date: string;
  amount: number;
  notes: string | null;
  created_at: string;
}

export interface InvestmentReturnInput {
  investment_id: number;
  return_date: string;
  amount: number;
  notes?: string | null;
  account_id?: number;
  recorded_by?: number;
}

export interface ExternalLoan {
  id: number;
  lender_name: string;
  amount: number;
  interest_rate: number;
  start_date: string;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface CreateExternalLoanInput {
  lender_name: string;
  amount: number;
  interest_rate: number;
  start_date: string;
  notes?: string | null;
  performed_by?: number;
}

export interface ExternalRepayment {
  id: number;
  loan_id: number;
  repay_date: string;
  principal_paid: number;
  interest_paid: number;
  notes: string | null;
  created_at: string;
}

export interface ExternalRepaymentInput {
  loan_id: number;
  repay_date: string;
  principal_paid: number;
  interest_paid: number;
  notes?: string | null;
  account_id?: number;
  recorded_by?: number;
}

export interface KPIDashboard {
  total_treasury: number;
  active_loans_out: number;
  total_interest_earned: number;
  total_penalty_collected: number;
  current_month_collection: number;
  total_active_members: number;
  pending_installments: number;
  overdue_loans: number;
  as_of: string;
}

export interface PLLine {
  label: string;
  amount: number;
}

export interface PLStatement {
  from_date: string;
  to_date: string;
  income: PLLine[];
  income_total: number;
  expenses: PLLine[];
  expenses_total: number;
  net_surplus: number;
}

export interface BalanceSheet {
  as_of_date: string;
  assets: PLLine[];
  assets_total: number;
  liabilities: PLLine[];
  liabilities_total: number;
  net_worth: number;
}

export interface CollectionReport {
  month: string;
  total_expected: number;
  total_collected: number;
  total_penalty: number;
  members_paid: number;
  members_pending: number;
  rows: TickRow[];
}

export interface MaturityRow {
  member_id: number;
  member_code: string;
  name: string;
  join_date: string;
  savings_term_months: number;
  fixed_monthly_amount: number;
  maturity_date: string;
  days_to_maturity: number;
  total_saved: number;
  expected_total: number;
}

export interface BackupImportResult {
  members: number;
  transactions: number;
  loans: number;
  loan_schedule: number;
  loan_repayments: number;
  investments: number;
  investment_returns: number;
  external_loans: number;
  external_loan_repayments: number;
  accounts: number;
  cashbook: number;
  expense_categories: number;
  expenses: number;
  settings: number;
  users: number;
  errors: string[];
}

export interface AuditEntry {
  id: number;
  table_name: string;
  record_id: number;
  action: string;
  old_values: string | null;
  new_values: string | null;
  performed_by: number | null;
  performed_at: string;
  performer_name: string | null;
}

// ── Auth ─────────────────────────────────────────────────────────

export const verifyPin = (username: string, pin: string) =>
  invoke<AuthUser>('verify_pin', { username, pin });

export const changePin = (username: string, oldPin: string, newPin: string) =>
  invoke<boolean>('change_pin', { username, oldPin, newPin });

export const createUser = (data: CreateUserInput) =>
  invoke<User>('create_user', { data });

export const listUsers = () => invoke<User[]>('list_users');

export const toggleUserActive = (userId: number, performedBy?: number) =>
  invoke<boolean>('toggle_user_active', { userId, performedBy });

// ── Members ──────────────────────────────────────────────────────

export const getMembers = (search?: string, category?: string) =>
  invoke<Member[]>('get_members', { search, category });

export const getMember = (id: number) =>
  invoke<Member>('get_member', { id });

export const createMember = (data: CreateMemberInput) =>
  invoke<Member>('create_member', { data });

export const updateMember = (id: number, data: UpdateMemberInput) =>
  invoke<Member>('update_member', { id, data });

export const deleteMember = (id: number, performedBy?: number) =>
  invoke<boolean>('delete_member', { id, performedBy });

export const getMemberStatement = (id: number) =>
  invoke<MemberStatement>('get_member_statement', { id });

export const importMembersCsv = (csvString: string, performedBy?: number) =>
  invoke<ImportMembersResult>('import_members_csv', { csvString, performedBy });

// ── Transactions ─────────────────────────────────────────────────

export const recordPayment = (data: PaymentInput) =>
  invoke<Transaction>('record_payment', { data });

export const getTransactions = (month?: string, memberId?: number) =>
  invoke<Transaction[]>('get_transactions', { month, memberId });

export const getTickSheet = (month: string) =>
  invoke<TickRow[]>('get_tick_sheet', { month });

export const getDefaulters = (month: string) =>
  invoke<Member[]>('get_defaulters', { month });

// ── Loans ────────────────────────────────────────────────────────

export const getLoans = (status?: string, memberId?: number) =>
  invoke<Loan[]>('get_loans', { status, memberId });

export const getLoan = (id: number) =>
  invoke<LoanDetail>('get_loan', { id });

export const createLoan = (data: CreateLoanInput) =>
  invoke<Loan>('create_loan', { data });

export const approveLoan = (id: number, approvedBy: number) =>
  invoke<Loan>('approve_loan', { data: { id, approved_by: approvedBy } });

export const disburseLoan = (
  id: number,
  disburseDate: string,
  accountId?: number,
  performedBy?: number,
) =>
  invoke<Loan>('disburse_loan', {
    data: { id, disburse_date: disburseDate, account_id: accountId, performed_by: performedBy },
  });

export const recordRepayment = (data: RepaymentInput) =>
  invoke<Repayment>('record_repayment', { data });

export const getLoanSchedule = (loanId: number) =>
  invoke<ScheduleRow[]>('get_loan_schedule', { loanId });

export const checkLoanEligibility = (memberId: number, amount: number) =>
  invoke<EligibilityResult>('check_loan_eligibility', { memberId, amount });

// ── Cash book ────────────────────────────────────────────────────

export const getAccounts = () => invoke<Account[]>('get_accounts');

export const getCashbook = (
  accountId?: number,
  fromDate?: string,
  toDate?: string,
) =>
  invoke<CashEntry[]>('get_cashbook', { accountId, fromDate, toDate });

export const getAccountBalance = (accountId: number) =>
  invoke<number>('get_account_balance', { accountId });

export const createAccount = (data: CreateAccountInput) =>
  invoke<Account>('create_account', { data });

// ── Expenses ─────────────────────────────────────────────────────

export const createExpense = (data: CreateExpenseInput) =>
  invoke<Expense>('create_expense', { data });

export const getExpenses = (
  fromDate?: string,
  toDate?: string,
  categoryId?: number,
) =>
  invoke<Expense[]>('get_expenses', { fromDate, toDate, categoryId });

export const getExpenseCategories = () =>
  invoke<ExpenseCategory[]>('get_expense_categories');

export const createExpenseCategory = (name: string) =>
  invoke<ExpenseCategory>('create_expense_category', { name });

// ── Investments ──────────────────────────────────────────────────

export const getInvestments = (status?: string) =>
  invoke<Investment[]>('get_investments', { status });

export const createInvestment = (data: CreateInvestmentInput) =>
  invoke<Investment>('create_investment', { data });

export const recordInvestmentReturn = (data: InvestmentReturnInput) =>
  invoke<InvestmentReturn>('record_investment_return', { data });

// ── External loans ───────────────────────────────────────────────

export const getExternalLoans = (status?: string) =>
  invoke<ExternalLoan[]>('get_external_loans', { status });

export const createExternalLoan = (data: CreateExternalLoanInput) =>
  invoke<ExternalLoan>('create_external_loan', { data });

export const recordExternalRepayment = (data: ExternalRepaymentInput) =>
  invoke<ExternalRepayment>('record_external_repayment', { data });

// ── Reports ──────────────────────────────────────────────────────

export const getDashboardKpis = () =>
  invoke<KPIDashboard>('get_dashboard_kpis');

export const getPLStatement = (fromDate: string, toDate: string) =>
  invoke<PLStatement>('get_pl_statement', { fromDate, toDate });

export const getBalanceSheet = (asOfDate: string) =>
  invoke<BalanceSheet>('get_balance_sheet', { asOfDate });

export const getCollectionReport = (month: string) =>
  invoke<CollectionReport>('get_collection_report', { month });

export const getMaturityReport = () =>
  invoke<MaturityRow[]>('get_maturity_report');

// ── Settings & system ────────────────────────────────────────────

export const getSettings = () =>
  invoke<Record<string, string>>('get_settings');

export const updateSetting = (key: string, value: string) =>
  invoke<boolean>('update_setting', { key, value });

export const isSetupComplete = () => invoke<boolean>('is_setup_complete');

export const getAppVersion = () => invoke<string>('get_app_version');

/**
 * Opens a Save File dialog, then writes the full DB backup to the chosen path.
 * Resolves `false` (without erroring) when the user cancels the dialog.
 */
export const exportBackup = async (): Promise<boolean> => {
  const path = await save({
    title: 'Export GramSeva backup',
    filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    defaultPath: `gramseva-backup-${new Date().toISOString().slice(0, 10)}.json`,
  });
  if (!path) return false;
  return invoke<boolean>('export_backup', { path });
};

/**
 * Opens an Open File dialog, then imports the chosen backup file.
 * Resolves `null` (without erroring) when the user cancels the dialog.
 */
export const importBackup = async (): Promise<BackupImportResult | null> => {
  const path = await open({
    title: 'Import GramSeva backup',
    multiple: false,
    filters: [{ name: 'JSON Backup', extensions: ['json'] }],
  });
  if (!path || Array.isArray(path)) return null;
  return invoke<BackupImportResult>('import_backup', { path });
};

// ── Audit log ────────────────────────────────────────────────────

export const getAuditLog = (
  tableName?: string,
  recordId?: number,
  limit = 100,
) =>
  invoke<AuditEntry[]>('get_audit_log', { tableName, recordId, limit });

export const getRecentActivity = (limit = 20) =>
  invoke<AuditEntry[]>('get_recent_activity', { limit });

// ── Lender / Financer types ──────────────────────────────────────

export interface Customer {
  id: number;
  cust_code: string;
  name: string;
  phone: string | null;
  phone2: string | null;
  address: string | null;
  id_type: string | null;
  id_number: string | null;
  photo_path: string | null;
  id_doc_path: string | null;
  occupation: string | null;
  area: string | null;
  notes: string | null;
  is_active: number;
  created_at: string;
}

export interface CreateCustomerInput {
  name: string;
  phone?: string | null;
  phone2?: string | null;
  address?: string | null;
  id_type?: string | null;
  id_number?: string | null;
  photo_path?: string | null;
  id_doc_path?: string | null;
  occupation?: string | null;
  area?: string | null;
  notes?: string | null;
  performed_by?: number;
}

export interface UpdateCustomerInput {
  name?: string;
  phone?: string | null;
  phone2?: string | null;
  address?: string | null;
  id_type?: string | null;
  id_number?: string | null;
  photo_path?: string | null;
  id_doc_path?: string | null;
  occupation?: string | null;
  area?: string | null;
  notes?: string | null;
  is_active?: number;
  performed_by?: number;
}

export interface CustomerLoanSummary {
  id: number;
  loan_no: string;
  principal: number;
  interest_rate: number;
  disburse_date: string;
  status: string;
}

export interface CustomerRepaymentRow {
  id: number;
  loan_id: number;
  receipt_no: string;
  repay_date: string;
  amount_paid: number;
  principal_paid: number;
  interest_paid: number;
}

export interface CustomerStatement {
  customer: Customer;
  loans: CustomerLoanSummary[];
  repayments: CustomerRepaymentRow[];
  total_principal: number;
  total_paid: number;
}

export interface CustomerLoan {
  id: number;
  customer_id: number;
  loan_no: string;
  principal: number;
  interest_rate: number;
  interest_type: string;
  collection_freq: string;
  tenure_value: number;
  tenure_unit: string;
  disburse_date: string;
  first_emi_date: string;
  status: string;
  collateral_type: string | null;
  collateral_desc: string | null;
  collateral_value: number | null;
  guarantor1_name: string | null;
  guarantor1_phone: string | null;
  guarantor2_name: string | null;
  guarantor2_phone: string | null;
  processing_fee: number;
  disbursed_amount: number;
  notes: string | null;
  created_by: number | null;
  created_at: string;
}

export interface CustomerScheduleRow {
  id: number;
  loan_id: number;
  installment_no: number;
  due_date: string;
  principal: number;
  interest: number;
  total_due: number;
  is_paid: number;
  paid_date: string | null;
  paid_amount: number | null;
}

export interface CustomerRepayment {
  id: number;
  loan_id: number;
  schedule_id: number | null;
  receipt_no: string;
  repay_date: string;
  amount_paid: number;
  principal_paid: number;
  interest_paid: number;
  penal_interest: number;
  collection_method: string | null;
  collected_by: number | null;
  notes: string | null;
  created_at: string;
}

export interface CreateCustomerLoanInput {
  customer_id: number;
  principal: number;
  interest_rate: number;
  interest_type?: string;
  collection_freq?: string;
  tenure_value: number;
  tenure_unit?: string;
  disburse_date: string;
  first_emi_date?: string | null;
  collateral_type?: string | null;
  collateral_desc?: string | null;
  collateral_value?: number | null;
  guarantor1_name?: string | null;
  guarantor1_phone?: string | null;
  guarantor2_name?: string | null;
  guarantor2_phone?: string | null;
  processing_fee?: number;
  notes?: string | null;
  account_id?: number;
  performed_by?: number;
}

export interface CustomerRepaymentInput {
  loan_id: number;
  repay_date: string;
  amount_paid: number;
  principal_paid: number;
  interest_paid: number;
  penal_interest?: number;
  collection_method?: string | null;
  notes?: string | null;
  recorded_by?: number;
}

export interface OverdueLoan {
  loan_id: number;
  loan_no: string;
  customer_id: number;
  customer_name: string;
  phone: string | null;
  principal: number;
  earliest_overdue: string;
  days_overdue: number;
  installments_overdue: number;
  amount_overdue: number;
}

export interface OutstandingCalc {
  loan_id: number;
  as_of_date: string;
  principal_outstanding: number;
  interest_outstanding: number;
  penal_interest: number;
  total_outstanding: number;
  days_overdue: number;
}

export interface Product {
  id: number;
  product_code: string;
  name: string;
  brand: string | null;
  category: string | null;
  mrp: number | null;
  cost_price: number | null;
  is_active: number;
  created_at: string;
}

export interface CreateProductInput {
  product_code?: string | null;
  name: string;
  brand?: string | null;
  category?: string | null;
  mrp?: number | null;
  cost_price?: number | null;
}

export interface UpdateProductInput {
  name?: string;
  brand?: string | null;
  category?: string | null;
  mrp?: number | null;
  cost_price?: number | null;
  is_active?: number;
}

export interface FinancerLoan {
  id: number;
  customer_id: number;
  loan_no: string;
  product_id: number | null;
  product_name: string;
  product_brand: string | null;
  serial_no: string | null;
  product_price: number;
  down_payment: number;
  financed_amount: number;
  emi_amount: number;
  total_emis: number;
  collection_freq: string;
  disburse_date: string;
  status: string;
  repossession_date: string | null;
  repossession_notes: string | null;
  notes: string | null;
  created_by: number | null;
  created_at: string;
}

export interface CreateFinancerLoanInput {
  customer_id: number;
  product_id?: number | null;
  product_name: string;
  product_brand?: string | null;
  serial_no?: string | null;
  product_price: number;
  down_payment?: number;
  emi_amount: number;
  total_emis: number;
  collection_freq?: string;
  disburse_date: string;
  notes?: string | null;
  account_id?: number;
  performed_by?: number;
}

export interface FinancerRepayment {
  id: number;
  loan_id: number;
  schedule_id: number | null;
  receipt_no: string;
  repay_date: string;
  amount_paid: number;
  late_fee_paid: number;
  collected_by: number | null;
  notes: string | null;
  created_at: string;
}

export interface FinancerRepaymentInput {
  loan_id: number;
  repay_date: string;
  amount_paid: number;
  late_fee_paid?: number;
  notes?: string | null;
  recorded_by?: number;
}

export interface Route {
  id: number;
  name: string;
  area: string | null;
  agent_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface CollectionSheet {
  id: number;
  sheet_date: string;
  route_id: number | null;
  agent_id: number | null;
  freq: string;
  total_due: number;
  total_collected: number;
  status: string;
  created_at: string;
}

export interface CollectionEntry {
  id: number;
  sheet_id: number;
  loan_id: number;
  loan_type: string;
  customer_id: number;
  amount_due: number;
  amount_paid: number;
  is_collected: number;
  notes: string | null;
  customer_name?: string;
  customer_phone?: string | null;
  loan_no?: string;
}

export interface SheetWithEntries {
  sheet: CollectionSheet;
  entries: CollectionEntry[];
}

export interface DailySummary {
  date: string;
  total_due: number;
  total_collected: number;
  sheets_count: number;
  entries_count: number;
  collected_count: number;
}

// ── Customers ────────────────────────────────────────────────────

export const getCustomers = (search?: string, area?: string, routeId?: number) =>
  invoke<Customer[]>('get_customers', { search, area, routeId });

export const getCustomer = (id: number) => invoke<Customer>('get_customer', { id });

export const createCustomer = (data: CreateCustomerInput) =>
  invoke<Customer>('create_customer', { data });

export const updateCustomer = (id: number, data: UpdateCustomerInput) =>
  invoke<Customer>('update_customer', { id, data });

export const getCustomerStatement = (id: number) =>
  invoke<CustomerStatement>('get_customer_statement', { id });

// ── Customer loans (Lender) ──────────────────────────────────────

export const getCustomerLoans = (status?: string, customerId?: number) =>
  invoke<CustomerLoan[]>('get_customer_loans', { status, customerId });

export const getCustomerLoanSchedule = (loanId: number) =>
  invoke<CustomerScheduleRow[]>('get_customer_loan_schedule', { loanId });

export const createCustomerLoan = (data: CreateCustomerLoanInput) =>
  invoke<CustomerLoan>('create_customer_loan', { data });

export const recordCustomerRepayment = (data: CustomerRepaymentInput) =>
  invoke<CustomerRepayment>('record_customer_repayment', { data });

export const getOverdueLoans = (daysOverdue?: number) =>
  invoke<OverdueLoan[]>('get_overdue_loans', { daysOverdue });

export const calculateOutstanding = (loanId: number, asOfDate: string) =>
  invoke<OutstandingCalc>('calculate_outstanding', { loanId, asOfDate });

// ── Products + Financer loans ────────────────────────────────────

export const getProducts = (search?: string, category?: string) =>
  invoke<Product[]>('get_products', { search, category });

export const createProduct = (data: CreateProductInput) =>
  invoke<Product>('create_product', { data });

export const updateProduct = (id: number, data: UpdateProductInput) =>
  invoke<Product>('update_product', { id, data });

export const getFinancerLoans = (status?: string, customerId?: number) =>
  invoke<FinancerLoan[]>('get_financer_loans', { status, customerId });

export const createFinancerLoan = (data: CreateFinancerLoanInput) =>
  invoke<FinancerLoan>('create_financer_loan', { data });

export const recordFinancerRepayment = (data: FinancerRepaymentInput) =>
  invoke<FinancerRepayment>('record_financer_repayment', { data });

export const markRepossessed = (
  loanId: number,
  date: string,
  notes?: string | null,
  performedBy?: number,
) => invoke<FinancerLoan>('mark_repossessed', { loanId, date, notes, performedBy });

// ── Collections + Routes ─────────────────────────────────────────

export const getRoutes = () => invoke<Route[]>('get_routes');

export const createRoute = (name: string, area?: string | null, agentId?: number) =>
  invoke<Route>('create_route', { name, area, agentId });

export const generateCollectionSheet = (routeId: number, date: string, freq: string) =>
  invoke<CollectionSheet>('generate_collection_sheet', { routeId, date, freq });

export const getCollectionSheet = (sheetId: number) =>
  invoke<SheetWithEntries>('get_collection_sheet', { sheetId });

export const markCollected = (entryId: number, amount: number) =>
  invoke<CollectionEntry>('mark_collected', { entryId, amount });

export const submitSheet = (sheetId: number) =>
  invoke<CollectionSheet>('submit_sheet', { sheetId });

export const getDailySummary = (date: string) =>
  invoke<DailySummary>('get_daily_summary', { date });

// ── Profiles / Multi-org ─────────────────────────────────────────

export interface Profile {
  id: string;
  name: string;
  db_filename: string;
  created_at: string;
  last_used: string;
  is_active: boolean;
}

export const listProfiles = () => invoke<Profile[]>('list_profiles');

export const createProfile = (orgName: string) =>
  invoke<Profile>('create_profile', { orgName });

export const deleteProfile = (profileId: string) =>
  invoke<boolean>('delete_profile', { profileId });

/**
 * Mark a profile as active and restart the app process. The returned promise
 * will reject when the backend process disappears — callers should catch and
 * ignore that error (the restart is the success signal).
 */
export const switchProfile = (profileId: string) =>
  invoke<boolean>('switch_profile', { profileId });
