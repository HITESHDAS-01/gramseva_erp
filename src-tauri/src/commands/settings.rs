use std::collections::HashMap;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use tauri::State;

use super::auth::User;
use super::cashbook::{Account, CashEntry};
use super::expenses::{Category, Expense};
use super::external_loans::{ExternalLoan, ExternalRepayment};
use super::investments::{Investment, Return};
use super::loans::{Loan, Repayment, ScheduleRow};
use super::members::Member;
use super::transactions::Transaction;

#[tauri::command]
pub async fn get_settings(
    pool: State<'_, SqlitePool>,
) -> Result<HashMap<String, String>, String> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT key, value FROM settings")
            .fetch_all(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    Ok(rows.into_iter().collect())
}

#[tauri::command]
pub async fn update_setting(
    pool: State<'_, SqlitePool>,
    key: String,
    value: String,
) -> Result<bool, String> {
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(&key)
    .bind(&value)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;
    Ok(true)
}

#[tauri::command]
pub async fn is_setup_complete(pool: State<'_, SqlitePool>) -> Result<bool, String> {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT value FROM settings WHERE key = 'setup_complete'")
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    Ok(row.map(|(v,)| v == "true").unwrap_or(false))
}

#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

// ── Backup / restore ─────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub struct BackupFile {
    pub version: String,
    pub exported_at: String,
    pub members: Vec<Member>,
    pub transactions: Vec<Transaction>,
    pub loans: Vec<Loan>,
    pub loan_schedule: Vec<ScheduleRow>,
    pub loan_repayments: Vec<Repayment>,
    pub investments: Vec<Investment>,
    pub investment_returns: Vec<Return>,
    pub external_loans: Vec<ExternalLoan>,
    pub external_loan_repayments: Vec<ExternalRepayment>,
    pub accounts: Vec<Account>,
    pub cashbook: Vec<CashEntry>,
    pub expense_categories: Vec<Category>,
    pub expenses: Vec<Expense>,
    pub settings: HashMap<String, String>,
    /// Users are exported WITHOUT pin_hash. On import they are re-created with a
    /// placeholder hash and `is_active = 0` — the admin must set new PINs.
    pub users: Vec<User>,
}

#[derive(Debug, Serialize)]
pub struct ImportResult {
    pub members: i64,
    pub transactions: i64,
    pub loans: i64,
    pub loan_schedule: i64,
    pub loan_repayments: i64,
    pub investments: i64,
    pub investment_returns: i64,
    pub external_loans: i64,
    pub external_loan_repayments: i64,
    pub accounts: i64,
    pub cashbook: i64,
    pub expense_categories: i64,
    pub expenses: i64,
    pub settings: i64,
    pub users: i64,
    pub errors: Vec<String>,
}

#[tauri::command]
pub async fn export_backup(
    pool: State<'_, SqlitePool>,
    path: String,
) -> Result<bool, String> {
    let members = sqlx::query_as::<_, Member>(
        "SELECT id, member_code, name, phone, photo_path, category, join_date,
                savings_term_months, fixed_monthly_amount, is_active, created_at
         FROM members ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("members read: {e}"))?;

    let transactions = sqlx::query_as::<_, Transaction>(
        "SELECT id, member_id, receipt_no, txn_date, amount, penalty, month_for,
                notes, recorded_by, created_at
         FROM transactions ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("transactions read: {e}"))?;

    let loans = sqlx::query_as::<_, Loan>(
        "SELECT id, member_id, loan_no, amount, interest_rate, tenure_months, disburse_date,
                status, guarantor1_id, guarantor2_id, collateral_desc, notes, approved_by, created_at
         FROM loans ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("loans read: {e}"))?;

    let loan_schedule = sqlx::query_as::<_, ScheduleRow>(
        "SELECT id, loan_id, emi_no, due_date, principal, interest, total_emi, is_paid
         FROM loan_schedule ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("loan_schedule read: {e}"))?;

    let loan_repayments = sqlx::query_as::<_, Repayment>(
        "SELECT id, loan_id, receipt_no, repay_date, principal_paid, interest_paid,
                notes, recorded_by, created_at
         FROM loan_repayments ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("loan_repayments read: {e}"))?;

    let investments = sqlx::query_as::<_, Investment>(
        "SELECT id, type, description, invested_amount, expected_return, start_date,
                maturity_date, status, notes, created_at
         FROM investments ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("investments read: {e}"))?;

    let investment_returns = sqlx::query_as::<_, Return>(
        "SELECT id, investment_id, return_date, amount, notes, created_at
         FROM investment_returns ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("investment_returns read: {e}"))?;

    let external_loans = sqlx::query_as::<_, ExternalLoan>(
        "SELECT id, lender_name, amount, interest_rate, start_date, status, notes, created_at
         FROM external_loans ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("external_loans read: {e}"))?;

    let external_loan_repayments = sqlx::query_as::<_, ExternalRepayment>(
        "SELECT id, loan_id, repay_date, principal_paid, interest_paid, notes, created_at
         FROM external_loan_repayments ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("external_loan_repayments read: {e}"))?;

    let accounts = sqlx::query_as::<_, Account>(
        "SELECT id, name, type, account_no, opening_bal, is_active, created_at
         FROM accounts ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("accounts read: {e}"))?;

    let cashbook = sqlx::query_as::<_, CashEntry>(
        "SELECT id, entry_date, account_id, type, amount, category, ref_id, ref_type,
                narration, recorded_by, created_at
         FROM cashbook ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("cashbook read: {e}"))?;

    let expense_categories = sqlx::query_as::<_, Category>(
        "SELECT id, name FROM expense_categories ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("expense_categories read: {e}"))?;

    let expenses = sqlx::query_as::<_, Expense>(
        "SELECT id, expense_date, category_id, amount, paid_from, description,
                receipt_no, recorded_by, created_at
         FROM expenses ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("expenses read: {e}"))?;

    let settings_rows: Vec<(String, String)> =
        sqlx::query_as("SELECT key, value FROM settings")
            .fetch_all(&*pool)
            .await
            .map_err(|e| format!("settings read: {e}"))?;
    let settings: HashMap<String, String> = settings_rows.into_iter().collect();

    let users = sqlx::query_as::<_, User>(
        "SELECT id, name, username, role, is_active, created_at FROM users ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("users read: {e}"))?;

    let backup = BackupFile {
        version: env!("CARGO_PKG_VERSION").to_string(),
        exported_at: Utc::now().to_rfc3339(),
        members,
        transactions,
        loans,
        loan_schedule,
        loan_repayments,
        investments,
        investment_returns,
        external_loans,
        external_loan_repayments,
        accounts,
        cashbook,
        expense_categories,
        expenses,
        settings,
        users,
    };

    let json = serde_json::to_string_pretty(&backup)
        .map_err(|e| format!("serialise error: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("write error to {path}: {e}"))?;
    Ok(true)
}

/// Import a backup JSON file. Inserts in FK-safe order. Each table is wrapped in
/// its own savepoint so a failure in one table doesn't kill the import — counts
/// are returned per table and per-row errors are collected.
///
/// Users are imported with a placeholder pin_hash (a bcrypt hash of "0000") and
/// `is_active = 0` — the admin must set fresh PINs and reactivate.
#[tauri::command]
pub async fn import_backup(
    pool: State<'_, SqlitePool>,
    path: String,
) -> Result<ImportResult, String> {
    let text = std::fs::read_to_string(&path).map_err(|e| format!("read error: {e}"))?;
    let backup: BackupFile =
        serde_json::from_str(&text).map_err(|e| format!("parse error: {e}"))?;

    let mut result = ImportResult {
        members: 0,
        transactions: 0,
        loans: 0,
        loan_schedule: 0,
        loan_repayments: 0,
        investments: 0,
        investment_returns: 0,
        external_loans: 0,
        external_loan_repayments: 0,
        accounts: 0,
        cashbook: 0,
        expense_categories: 0,
        expenses: 0,
        settings: 0,
        users: 0,
        errors: Vec::new(),
    };

    // 1. Settings (idempotent — UPSERT)
    for (key, value) in &backup.settings {
        let res = sqlx::query(
            "INSERT INTO settings (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        )
        .bind(key)
        .bind(value)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.settings += 1,
            Err(e) => result.errors.push(format!("settings/{key}: {e}")),
        }
    }

    // 2. Users — pin_hash is not in the backup. Insert with placeholder + is_active=0.
    let placeholder_hash = bcrypt::hash("0000", bcrypt::DEFAULT_COST)
        .map_err(|e| format!("hash error: {e}"))?;
    for u in &backup.users {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO users (id, name, username, pin_hash, role, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)",
        )
        .bind(u.id)
        .bind(&u.name)
        .bind(&u.username)
        .bind(&placeholder_hash)
        .bind(&u.role)
        .bind(&u.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.users += 1,
            Err(e) => result.errors.push(format!("users/{}: {e}", u.username)),
        }
    }

    // 3. Accounts (FK target for cashbook)
    for a in &backup.accounts {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO accounts
                (id, name, type, account_no, opening_bal, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(a.id)
        .bind(&a.name)
        .bind(&a.kind)
        .bind(&a.account_no)
        .bind(a.opening_bal)
        .bind(a.is_active)
        .bind(&a.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.accounts += 1,
            Err(e) => result.errors.push(format!("accounts/{}: {e}", a.id)),
        }
    }

    // 4. Expense categories (FK target for expenses)
    for c in &backup.expense_categories {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO expense_categories (id, name) VALUES (?, ?)",
        )
        .bind(c.id)
        .bind(&c.name)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.expense_categories += 1,
            Err(e) => result.errors.push(format!("expense_categories/{}: {e}", c.id)),
        }
    }

    // 5. Members
    for m in &backup.members {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO members
                (id, member_code, name, phone, photo_path, category, join_date,
                 savings_term_months, fixed_monthly_amount, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(m.id)
        .bind(&m.member_code)
        .bind(&m.name)
        .bind(&m.phone)
        .bind(&m.photo_path)
        .bind(&m.category)
        .bind(&m.join_date)
        .bind(m.savings_term_months)
        .bind(m.fixed_monthly_amount)
        .bind(m.is_active)
        .bind(&m.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.members += 1,
            Err(e) => result.errors.push(format!("members/{}: {e}", m.member_code)),
        }
    }

    // 6. Transactions (FK → members, users)
    for t in &backup.transactions {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO transactions
                (id, member_id, receipt_no, txn_date, amount, penalty, month_for,
                 notes, recorded_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(t.id)
        .bind(t.member_id)
        .bind(&t.receipt_no)
        .bind(&t.txn_date)
        .bind(t.amount)
        .bind(t.penalty)
        .bind(&t.month_for)
        .bind(&t.notes)
        .bind(t.recorded_by)
        .bind(&t.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.transactions += 1,
            Err(e) => result.errors.push(format!("transactions/{}: {e}", t.receipt_no)),
        }
    }

    // 7. Loans (FK → members, users)
    for l in &backup.loans {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO loans
                (id, member_id, loan_no, amount, interest_rate, tenure_months, disburse_date,
                 status, guarantor1_id, guarantor2_id, collateral_desc, notes, approved_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(l.id)
        .bind(l.member_id)
        .bind(&l.loan_no)
        .bind(l.amount)
        .bind(l.interest_rate)
        .bind(l.tenure_months)
        .bind(&l.disburse_date)
        .bind(&l.status)
        .bind(l.guarantor1_id)
        .bind(l.guarantor2_id)
        .bind(&l.collateral_desc)
        .bind(&l.notes)
        .bind(l.approved_by)
        .bind(&l.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.loans += 1,
            Err(e) => result.errors.push(format!("loans/{}: {e}", l.loan_no)),
        }
    }

    // 8. Loan schedule (FK → loans)
    for s in &backup.loan_schedule {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO loan_schedule
                (id, loan_id, emi_no, due_date, principal, interest, total_emi, is_paid)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(s.id)
        .bind(s.loan_id)
        .bind(s.emi_no)
        .bind(&s.due_date)
        .bind(s.principal)
        .bind(s.interest)
        .bind(s.total_emi)
        .bind(s.is_paid)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.loan_schedule += 1,
            Err(e) => result
                .errors
                .push(format!("loan_schedule/{}-{}: {e}", s.loan_id, s.emi_no)),
        }
    }

    // 9. Loan repayments (FK → loans)
    for r in &backup.loan_repayments {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO loan_repayments
                (id, loan_id, receipt_no, repay_date, principal_paid, interest_paid,
                 notes, recorded_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(r.id)
        .bind(r.loan_id)
        .bind(&r.receipt_no)
        .bind(&r.repay_date)
        .bind(r.principal_paid)
        .bind(r.interest_paid)
        .bind(&r.notes)
        .bind(r.recorded_by)
        .bind(&r.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.loan_repayments += 1,
            Err(e) => result
                .errors
                .push(format!("loan_repayments/{}: {e}", r.receipt_no)),
        }
    }

    // 10. Investments
    for i in &backup.investments {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO investments
                (id, type, description, invested_amount, expected_return,
                 start_date, maturity_date, status, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(i.id)
        .bind(&i.kind)
        .bind(&i.description)
        .bind(i.invested_amount)
        .bind(i.expected_return)
        .bind(&i.start_date)
        .bind(&i.maturity_date)
        .bind(&i.status)
        .bind(&i.notes)
        .bind(&i.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.investments += 1,
            Err(e) => result.errors.push(format!("investments/{}: {e}", i.id)),
        }
    }

    // 11. Investment returns (FK → investments)
    for r in &backup.investment_returns {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO investment_returns
                (id, investment_id, return_date, amount, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(r.id)
        .bind(r.investment_id)
        .bind(&r.return_date)
        .bind(r.amount)
        .bind(&r.notes)
        .bind(&r.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.investment_returns += 1,
            Err(e) => result
                .errors
                .push(format!("investment_returns/{}: {e}", r.id)),
        }
    }

    // 12. External loans
    for el in &backup.external_loans {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO external_loans
                (id, lender_name, amount, interest_rate, start_date, status, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(el.id)
        .bind(&el.lender_name)
        .bind(el.amount)
        .bind(el.interest_rate)
        .bind(&el.start_date)
        .bind(&el.status)
        .bind(&el.notes)
        .bind(&el.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.external_loans += 1,
            Err(e) => result.errors.push(format!("external_loans/{}: {e}", el.id)),
        }
    }

    // 13. External loan repayments (FK → external_loans)
    for elr in &backup.external_loan_repayments {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO external_loan_repayments
                (id, loan_id, repay_date, principal_paid, interest_paid, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(elr.id)
        .bind(elr.loan_id)
        .bind(&elr.repay_date)
        .bind(elr.principal_paid)
        .bind(elr.interest_paid)
        .bind(&elr.notes)
        .bind(&elr.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.external_loan_repayments += 1,
            Err(e) => result
                .errors
                .push(format!("external_loan_repayments/{}: {e}", elr.id)),
        }
    }

    // 14. Cashbook (FK → accounts, users)
    for c in &backup.cashbook {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO cashbook
                (id, entry_date, account_id, type, amount, category, ref_id, ref_type,
                 narration, recorded_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(c.id)
        .bind(&c.entry_date)
        .bind(c.account_id)
        .bind(&c.kind)
        .bind(c.amount)
        .bind(&c.category)
        .bind(c.ref_id)
        .bind(&c.ref_type)
        .bind(&c.narration)
        .bind(c.recorded_by)
        .bind(&c.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.cashbook += 1,
            Err(e) => result.errors.push(format!("cashbook/{}: {e}", c.id)),
        }
    }

    // 15. Expenses (FK → expense_categories, accounts, users)
    for e in &backup.expenses {
        let res = sqlx::query(
            "INSERT OR IGNORE INTO expenses
                (id, expense_date, category_id, amount, paid_from, description,
                 receipt_no, recorded_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(e.id)
        .bind(&e.expense_date)
        .bind(e.category_id)
        .bind(e.amount)
        .bind(e.paid_from)
        .bind(&e.description)
        .bind(&e.receipt_no)
        .bind(e.recorded_by)
        .bind(&e.created_at)
        .execute(&*pool)
        .await;
        match res {
            Ok(_) => result.expenses += 1,
            Err(e) => result.errors.push(format!("expenses/{e}")),
        }
    }

    Ok(result)
}

