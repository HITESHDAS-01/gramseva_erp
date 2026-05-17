use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct ExternalLoan {
    pub id: i64,
    pub lender_name: String,
    pub amount: f64,
    pub interest_rate: f64,
    pub start_date: String,
    pub status: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct ExternalRepayment {
    pub id: i64,
    pub loan_id: i64,
    pub repay_date: String,
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateExternalLoanInput {
    pub lender_name: String,
    pub amount: f64,
    pub interest_rate: f64,
    pub start_date: String,
    pub notes: Option<String>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct ExternalRepaymentInput {
    pub loan_id: i64,
    pub repay_date: String,          // YYYY-MM-DD
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub notes: Option<String>,
    pub account_id: Option<i64>,     // defaults to 1 (Cash in Hand)
    pub recorded_by: Option<i64>,
}

#[tauri::command]
pub async fn get_external_loans(
    pool: State<'_, SqlitePool>,
    status: Option<String>,
) -> Result<Vec<ExternalLoan>, String> {
    let mut sql = String::from(
        "SELECT id, lender_name, amount, interest_rate, start_date, status, notes, created_at
         FROM external_loans WHERE 1=1",
    );
    if status.is_some() {
        sql.push_str(" AND status = ?");
    }
    sql.push_str(" ORDER BY start_date DESC, id DESC");

    let mut q = sqlx::query_as::<_, ExternalLoan>(&sql);
    if let Some(s) = &status {
        q = q.bind(s.clone());
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn create_external_loan(
    pool: State<'_, SqlitePool>,
    data: CreateExternalLoanInput,
) -> Result<ExternalLoan, String> {
    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO external_loans
            (lender_name, amount, interest_rate, start_date, notes, status)
         VALUES (?, ?, ?, ?, ?, 'active')
         RETURNING id, created_at",
    )
    .bind(&data.lender_name)
    .bind(data.amount)
    .bind(data.interest_rate)
    .bind(&data.start_date)
    .bind(&data.notes)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let loan = ExternalLoan {
        id: row.0,
        lender_name: data.lender_name,
        amount: data.amount,
        interest_rate: data.interest_rate,
        start_date: data.start_date,
        status: "active".to_string(),
        notes: data.notes,
        created_at: row.1,
    };

    let snapshot = serde_json::to_string(&loan).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('external_loans', ?, 'INSERT', ?, ?)",
    )
    .bind(loan.id)
    .bind(&snapshot)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(loan)
}

/// Record a repayment to an external lender. Atomically:
///   1. inserts external_loan_repayments row,
///   2. mirrors as cashbook `expense` (principal + interest leaving the account),
///   3. writes audit_log.
#[tauri::command]
pub async fn record_external_repayment(
    pool: State<'_, SqlitePool>,
    data: ExternalRepaymentInput,
) -> Result<ExternalRepayment, String> {
    let account_id = data.account_id.unwrap_or(1);

    let lender_row: Option<(String,)> =
        sqlx::query_as("SELECT lender_name FROM external_loans WHERE id = ?")
            .bind(data.loan_id)
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let lender_name = lender_row
        .map(|(n,)| n)
        .ok_or_else(|| "external loan not found".to_string())?;

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO external_loan_repayments
            (loan_id, repay_date, principal_paid, interest_paid, notes)
         VALUES (?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.loan_id)
    .bind(&data.repay_date)
    .bind(data.principal_paid)
    .bind(data.interest_paid)
    .bind(&data.notes)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("repayment insert error: {e}"))?;

    let repayment = ExternalRepayment {
        id: row.0,
        loan_id: data.loan_id,
        repay_date: data.repay_date.clone(),
        principal_paid: data.principal_paid,
        interest_paid: data.interest_paid,
        notes: data.notes.clone(),
        created_at: row.1,
    };

    let total_out = data.principal_paid + data.interest_paid;
    let narration = format!("External loan repayment — {lender_name}");
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, ?, 'expense', ?, 'external_loan_repayment', ?, 'external_repayment', ?, ?)",
    )
    .bind(&repayment.repay_date)
    .bind(account_id)
    .bind(total_out)
    .bind(repayment.id)
    .bind(&narration)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    let snapshot = serde_json::to_string(&repayment).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('external_loan_repayments', ?, 'INSERT', ?, ?)",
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
