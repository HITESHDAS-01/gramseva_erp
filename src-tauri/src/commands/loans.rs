use chrono::{Datelike, Months, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Loan {
    pub id: i64,
    pub member_id: i64,
    pub loan_no: String,
    pub amount: f64,
    pub interest_rate: f64,
    pub tenure_months: i64,
    pub disburse_date: Option<String>,
    pub status: String,
    pub guarantor1_id: Option<i64>,
    pub guarantor2_id: Option<i64>,
    pub collateral_desc: Option<String>,
    pub notes: Option<String>,
    pub approved_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct ScheduleRow {
    pub id: i64,
    pub loan_id: i64,
    pub emi_no: i64,
    pub due_date: String,
    pub principal: f64,
    pub interest: f64,
    pub total_emi: f64,
    pub is_paid: i64,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Repayment {
    pub id: i64,
    pub loan_id: i64,
    pub receipt_no: String,
    pub repay_date: String,
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub notes: Option<String>,
    pub recorded_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct LoanDetail {
    pub loan: Loan,
    pub schedule: Vec<ScheduleRow>,
    pub repayments: Vec<Repayment>,
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub principal_outstanding: f64,
}

#[derive(Debug, Deserialize)]
pub struct CreateLoanInput {
    pub member_id: i64,
    pub amount: f64,
    pub interest_rate: f64,
    pub tenure_months: i64,
    pub guarantor1_id: Option<i64>,
    pub guarantor2_id: Option<i64>,
    pub collateral_desc: Option<String>,
    pub notes: Option<String>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct RepaymentInput {
    pub loan_id: i64,
    pub repay_date: String,        // YYYY-MM-DD
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub notes: Option<String>,
    pub recorded_by: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct EligibilityResult {
    pub eligible: bool,
    pub member_id: i64,
    pub requested: f64,
    pub total_savings: f64,
    pub max_loan: f64,
    pub savings_multiplier: f64,
    pub reason: Option<String>,
}

const LOAN_COLS: &str =
    "id, member_id, loan_no, amount, interest_rate, tenure_months, disburse_date, status, \
     guarantor1_id, guarantor2_id, collateral_desc, notes, approved_by, created_at";

#[tauri::command]
pub async fn get_loans(
    pool: State<'_, SqlitePool>,
    status: Option<String>,
    member_id: Option<i64>,
) -> Result<Vec<Loan>, String> {
    let mut sql = format!("SELECT {LOAN_COLS} FROM loans WHERE 1=1");
    if status.is_some() {
        sql.push_str(" AND status = ?");
    }
    if member_id.is_some() {
        sql.push_str(" AND member_id = ?");
    }
    sql.push_str(" ORDER BY created_at DESC");

    let mut q = sqlx::query_as::<_, Loan>(&sql);
    if let Some(s) = &status {
        q = q.bind(s.clone());
    }
    if let Some(id) = member_id {
        q = q.bind(id);
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn get_loan(pool: State<'_, SqlitePool>, id: i64) -> Result<LoanDetail, String> {
    let sql = format!("SELECT {LOAN_COLS} FROM loans WHERE id = ?");
    let loan = sqlx::query_as::<_, Loan>(&sql)
        .bind(id)
        .fetch_optional(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?
        .ok_or_else(|| "loan not found".to_string())?;

    let schedule = sqlx::query_as::<_, ScheduleRow>(
        "SELECT id, loan_id, emi_no, due_date, principal, interest, total_emi, is_paid
         FROM loan_schedule WHERE loan_id = ? ORDER BY emi_no ASC",
    )
    .bind(id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let repayments = sqlx::query_as::<_, Repayment>(
        "SELECT id, loan_id, receipt_no, repay_date, principal_paid, interest_paid,
                notes, recorded_by, created_at
         FROM loan_repayments WHERE loan_id = ? ORDER BY repay_date DESC, id DESC",
    )
    .bind(id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let principal_paid: f64 = repayments.iter().map(|r| r.principal_paid).sum();
    let interest_paid: f64 = repayments.iter().map(|r| r.interest_paid).sum();
    let principal_outstanding = (loan.amount - principal_paid).max(0.0);

    Ok(LoanDetail {
        loan,
        schedule,
        repayments,
        principal_paid,
        interest_paid,
        principal_outstanding,
    })
}

/// Create a loan in `pending` status — no schedule, no disbursement, no cashbook entry yet.
/// loan_no is generated as `LN-YYYY-XXXX` (XXXX = 1-based sequence within the year).
#[tauri::command]
pub async fn create_loan(
    pool: State<'_, SqlitePool>,
    data: CreateLoanInput,
) -> Result<Loan, String> {
    let year = Utc::now().year();
    let prefix = format!("LN-{year}-");
    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM loans WHERE loan_no LIKE ?")
        .bind(format!("{prefix}%"))
        .fetch_one(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;
    let loan_no = format!("{prefix}{:04}", count + 1);

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO loans
            (member_id, loan_no, amount, interest_rate, tenure_months,
             guarantor1_id, guarantor2_id, collateral_desc, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
         RETURNING id, created_at",
    )
    .bind(data.member_id)
    .bind(&loan_no)
    .bind(data.amount)
    .bind(data.interest_rate)
    .bind(data.tenure_months)
    .bind(data.guarantor1_id)
    .bind(data.guarantor2_id)
    .bind(&data.collateral_desc)
    .bind(&data.notes)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let loan = Loan {
        id: row.0,
        member_id: data.member_id,
        loan_no,
        amount: data.amount,
        interest_rate: data.interest_rate,
        tenure_months: data.tenure_months,
        disburse_date: None,
        status: "pending".to_string(),
        guarantor1_id: data.guarantor1_id,
        guarantor2_id: data.guarantor2_id,
        collateral_desc: data.collateral_desc,
        notes: data.notes,
        approved_by: None,
        created_at: row.1,
    };

    write_loan_audit(&*pool, loan.id, "INSERT", None, Some(&loan), data.performed_by).await?;
    Ok(loan)
}

#[derive(Debug, Deserialize)]
pub struct ApproveLoanInput {
    pub id: i64,
    pub approved_by: i64,
}

#[tauri::command]
pub async fn approve_loan(
    pool: State<'_, SqlitePool>,
    data: ApproveLoanInput,
) -> Result<Loan, String> {
    let before = fetch_loan(&*pool, data.id).await?;
    if before.status != "pending" {
        return Err(format!(
            "loan {} is in status '{}', only 'pending' loans can be approved",
            before.loan_no, before.status
        ));
    }

    sqlx::query("UPDATE loans SET status = 'approved', approved_by = ? WHERE id = ?")
        .bind(data.approved_by)
        .bind(data.id)
        .execute(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    let after = fetch_loan(&*pool, data.id).await?;
    write_loan_audit(
        &*pool,
        data.id,
        "UPDATE",
        Some(&before),
        Some(&after),
        Some(data.approved_by),
    )
    .await?;
    Ok(after)
}

#[derive(Debug, Deserialize)]
pub struct DisburseLoanInput {
    pub id: i64,
    pub disburse_date: String,       // YYYY-MM-DD
    pub account_id: Option<i64>,     // defaults to 1 (Cash in Hand)
    pub performed_by: Option<i64>,
}

/// Move loan to `active` status. Generates the flat-rate EMI schedule,
/// writes a single cashbook `expense` row (money leaving Cash in Hand),
/// and an audit_log entry — all in one transaction.
#[tauri::command]
pub async fn disburse_loan(
    pool: State<'_, SqlitePool>,
    data: DisburseLoanInput,
) -> Result<Loan, String> {
    let before = fetch_loan(&*pool, data.id).await?;
    if before.status != "approved" && before.status != "pending" {
        return Err(format!(
            "loan {} is in status '{}', only 'pending' or 'approved' loans can be disbursed",
            before.loan_no, before.status
        ));
    }

    let start_date = NaiveDate::parse_from_str(&data.disburse_date, "%Y-%m-%d")
        .map_err(|_| format!("disburse_date must be YYYY-MM-DD, got '{}'", data.disburse_date))?;
    let account_id = data.account_id.unwrap_or(1);

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    // Promote to active + record disburse date.
    sqlx::query("UPDATE loans SET status = 'active', disburse_date = ? WHERE id = ?")
        .bind(&data.disburse_date)
        .bind(data.id)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("update loan error: {e}"))?;

    // Flat-rate schedule (blueprint default).
    //   monthly_interest = principal * rate% / 12
    //   monthly_principal = principal / tenure
    //   total_emi = monthly_principal + monthly_interest
    let monthly_interest = (before.amount * before.interest_rate) / 100.0 / 12.0;
    let monthly_principal = before.amount / before.tenure_months as f64;
    let total_emi = monthly_principal + monthly_interest;

    for i in 1..=before.tenure_months {
        let due = start_date
            .checked_add_months(Months::new(i as u32))
            .ok_or_else(|| format!("date overflow at EMI #{i}"))?;
        sqlx::query(
            "INSERT INTO loan_schedule (loan_id, emi_no, due_date, principal, interest, total_emi)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(data.id)
        .bind(i)
        .bind(due.format("%Y-%m-%d").to_string())
        .bind(monthly_principal)
        .bind(monthly_interest)
        .bind(total_emi)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("schedule insert error at EMI #{i}: {e}"))?;
    }

    // Cashbook: money out from the disbursing account.
    let narration = format!("Loan disbursement — {}", before.loan_no);
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, ?, 'expense', ?, 'loan_disbursement', ?, 'loan', ?, ?)",
    )
    .bind(&data.disburse_date)
    .bind(account_id)
    .bind(before.amount)
    .bind(data.id)
    .bind(&narration)
    .bind(data.performed_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;

    let after = fetch_loan(&*pool, data.id).await?;
    write_loan_audit(
        &*pool,
        data.id,
        "UPDATE",
        Some(&before),
        Some(&after),
        data.performed_by,
    )
    .await?;
    Ok(after)
}

/// Record a repayment. Atomically:
///   1. inserts loan_repayments row (auto receipt REP-YYYYMMDD-XXXX),
///   2. marks earliest unpaid schedule rows as is_paid=1 up to principal_paid,
///   3. inserts cashbook `income` entry for principal + interest,
///   4. closes the loan if cumulative principal_paid >= original amount,
///   5. writes audit_log.
#[tauri::command]
pub async fn record_repayment(
    pool: State<'_, SqlitePool>,
    data: RepaymentInput,
) -> Result<Repayment, String> {
    let before = fetch_loan(&*pool, data.loan_id).await?;
    if before.status == "closed" {
        return Err(format!("loan {} is already closed", before.loan_no));
    }

    let date_compact = data.repay_date.replace('-', "");
    if date_compact.len() != 8 {
        return Err(format!(
            "repay_date must be YYYY-MM-DD, got '{}'",
            data.repay_date
        ));
    }
    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM loan_repayments WHERE repay_date = ?")
            .bind(&data.repay_date)
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let receipt_no = format!("REP-{}-{:04}", date_compact, count + 1);

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO loan_repayments
            (loan_id, receipt_no, repay_date, principal_paid, interest_paid, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.loan_id)
    .bind(&receipt_no)
    .bind(&data.repay_date)
    .bind(data.principal_paid)
    .bind(data.interest_paid)
    .bind(&data.notes)
    .bind(data.recorded_by)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("repayment insert error: {e}"))?;

    let repayment = Repayment {
        id: row.0,
        loan_id: data.loan_id,
        receipt_no: receipt_no.clone(),
        repay_date: data.repay_date.clone(),
        principal_paid: data.principal_paid,
        interest_paid: data.interest_paid,
        notes: data.notes.clone(),
        recorded_by: data.recorded_by,
        created_at: row.1,
    };

    // Settle schedule rows oldest-first, up to the principal amount in this receipt.
    let mut remaining = data.principal_paid;
    let unpaid_rows: Vec<(i64, f64)> = sqlx::query_as(
        "SELECT id, principal FROM loan_schedule
         WHERE loan_id = ? AND is_paid = 0
         ORDER BY emi_no ASC",
    )
    .bind(data.loan_id)
    .fetch_all(&mut *tx)
    .await
    .map_err(|e| format!("schedule lookup error: {e}"))?;

    for (schedule_id, principal) in unpaid_rows {
        if remaining + 0.005 < principal {
            // Not enough left to cover this EMI's principal — leave it open.
            break;
        }
        sqlx::query("UPDATE loan_schedule SET is_paid = 1 WHERE id = ?")
            .bind(schedule_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("schedule update error: {e}"))?;
        remaining -= principal;
    }

    // Cashbook: money in to Cash in Hand (account 1) — total = principal + interest.
    let narration = format!("Loan repayment — receipt {receipt_no} ({})", before.loan_no);
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, 1, 'income', ?, 'loan_repayment', ?, 'loan_repayment', ?, ?)",
    )
    .bind(&data.repay_date)
    .bind(data.principal_paid + data.interest_paid)
    .bind(repayment.id)
    .bind(&narration)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    // Close the loan if cumulative principal_paid now covers the full original amount.
    let (total_principal_paid,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(principal_paid), 0.0) FROM loan_repayments WHERE loan_id = ?",
    )
    .bind(data.loan_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("repayment sum error: {e}"))?;

    if total_principal_paid + 0.005 >= before.amount {
        sqlx::query("UPDATE loans SET status = 'closed' WHERE id = ?")
            .bind(data.loan_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("close loan error: {e}"))?;
    }

    // Audit log
    let snapshot = serde_json::to_string(&repayment).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('loan_repayments', ?, 'INSERT', ?, ?)",
    )
    .bind(repayment.id)
    .bind(&snapshot)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("audit insert error: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;

    Ok(repayment)
}

#[tauri::command]
pub async fn get_loan_schedule(
    pool: State<'_, SqlitePool>,
    loan_id: i64,
) -> Result<Vec<ScheduleRow>, String> {
    sqlx::query_as::<_, ScheduleRow>(
        "SELECT id, loan_id, emi_no, due_date, principal, interest, total_emi, is_paid
         FROM loan_schedule WHERE loan_id = ? ORDER BY emi_no ASC",
    )
    .bind(loan_id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

/// Check whether a member is eligible for a loan of the given amount.
/// Rule: max_loan = total_savings * savings_multiplier (from settings, default 3).
#[tauri::command]
pub async fn check_loan_eligibility(
    pool: State<'_, SqlitePool>,
    member_id: i64,
    amount: f64,
) -> Result<EligibilityResult, String> {
    let (total_savings,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM transactions WHERE member_id = ?",
    )
    .bind(member_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let multiplier_row: Option<(String,)> =
        sqlx::query_as("SELECT value FROM settings WHERE key = 'savings_multiplier'")
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let savings_multiplier: f64 = multiplier_row
        .and_then(|(v,)| v.parse().ok())
        .unwrap_or(3.0);

    let max_loan = total_savings * savings_multiplier;
    let eligible = amount <= max_loan && amount > 0.0;
    let reason = if !eligible {
        Some(format!(
            "Requested {amount} exceeds max {max_loan} (savings {total_savings} × {savings_multiplier})"
        ))
    } else {
        None
    };

    Ok(EligibilityResult {
        eligible,
        member_id,
        requested: amount,
        total_savings,
        max_loan,
        savings_multiplier,
        reason,
    })
}

// ── Internals ─────────────────────────────────────────────────────

async fn fetch_loan(pool: &SqlitePool, id: i64) -> Result<Loan, String> {
    let sql = format!("SELECT {LOAN_COLS} FROM loans WHERE id = ?");
    sqlx::query_as::<_, Loan>(&sql)
        .bind(id)
        .fetch_optional(pool)
        .await
        .map_err(|e| format!("db error: {e}"))?
        .ok_or_else(|| "loan not found".to_string())
}

async fn write_loan_audit(
    pool: &SqlitePool,
    record_id: i64,
    action: &str,
    old: Option<&Loan>,
    new: Option<&Loan>,
    performed_by: Option<i64>,
) -> Result<(), String> {
    let old_json = old.map(|l| serde_json::to_string(l).unwrap_or_default());
    let new_json = new.map(|l| serde_json::to_string(l).unwrap_or_default());
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, old_values, new_values, performed_by)
         VALUES ('loans', ?, ?, ?, ?, ?)",
    )
    .bind(record_id)
    .bind(action)
    .bind(&old_json)
    .bind(&new_json)
    .bind(performed_by)
    .execute(pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;
    Ok(())
}
