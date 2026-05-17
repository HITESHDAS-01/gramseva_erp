use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use super::members::Member;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Transaction {
    pub id: i64,
    pub member_id: i64,
    pub receipt_no: String,
    pub txn_date: String,
    pub amount: f64,
    pub penalty: f64,
    pub month_for: String,
    pub notes: Option<String>,
    pub recorded_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct PaymentInput {
    pub member_id: i64,
    pub txn_date: String,           // YYYY-MM-DD
    pub amount: f64,
    pub penalty: f64,
    pub month_for: String,          // YYYY-MM
    pub notes: Option<String>,
    pub recorded_by: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct TickRow {
    pub member_id: i64,
    pub member_code: String,
    pub name: String,
    pub expected: f64,
    pub paid: f64,
    pub penalty: f64,
    pub is_paid: i64,
    pub paid_date: Option<String>,
    pub receipt_no: Option<String>,
}

/// Record a savings/installment payment. Atomically:
///   1. inserts the transaction row (auto-generated receipt RCPT-YYYYMMDD-XXXX),
///   2. mirrors it as a cashbook income entry against Cash in Hand (account 1),
///   3. writes one audit_log entry.
/// Wrapped in a single SQLite transaction so a cashbook/audit failure rolls
/// the whole thing back.
#[tauri::command]
pub async fn record_payment(
    pool: State<'_, SqlitePool>,
    data: PaymentInput,
) -> Result<Transaction, String> {
    // Auto receipt number: RCPT-YYYYMMDD-XXXX where XXXX is the 1-based count
    // of transactions already recorded on this same txn_date.
    let date_compact = data.txn_date.replace('-', "");
    if date_compact.len() != 8 {
        return Err(format!("txn_date must be YYYY-MM-DD, got '{}'", data.txn_date));
    }

    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM transactions WHERE txn_date = ?")
            .bind(&data.txn_date)
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let receipt_no = format!("RCPT-{}-{:04}", date_compact, count + 1);

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO transactions
            (member_id, receipt_no, txn_date, amount, penalty, month_for, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.member_id)
    .bind(&receipt_no)
    .bind(&data.txn_date)
    .bind(data.amount)
    .bind(data.penalty)
    .bind(&data.month_for)
    .bind(&data.notes)
    .bind(data.recorded_by)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("insert tx error: {e}"))?;

    let txn = Transaction {
        id: row.0,
        member_id: data.member_id,
        receipt_no: receipt_no.clone(),
        txn_date: data.txn_date.clone(),
        amount: data.amount,
        penalty: data.penalty,
        month_for: data.month_for.clone(),
        notes: data.notes.clone(),
        recorded_by: data.recorded_by,
        created_at: row.1,
    };

    // Cashbook mirror — credit Cash in Hand (account_id=1, seeded in migration 003).
    let narration = format!("Savings collection — receipt {receipt_no}");
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, 1, 'income', ?, 'savings', ?, 'transaction', ?, ?)",
    )
    .bind(&txn.txn_date)
    .bind(txn.amount + txn.penalty)
    .bind(txn.id)
    .bind(&narration)
    .bind(txn.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    // Audit log
    let snapshot = serde_json::to_string(&txn).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('transactions', ?, 'INSERT', ?, ?)",
    )
    .bind(txn.id)
    .bind(&snapshot)
    .bind(txn.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("audit insert error: {e}"))?;

    tx.commit().await.map_err(|e| format!("commit error: {e}"))?;
    Ok(txn)
}

#[tauri::command]
pub async fn get_transactions(
    pool: State<'_, SqlitePool>,
    month: Option<String>,
    member_id: Option<i64>,
) -> Result<Vec<Transaction>, String> {
    let mut sql = String::from(
        "SELECT id, member_id, receipt_no, txn_date, amount, penalty, month_for,
                notes, recorded_by, created_at
         FROM transactions WHERE 1=1",
    );
    if month.is_some() {
        sql.push_str(" AND month_for = ?");
    }
    if member_id.is_some() {
        sql.push_str(" AND member_id = ?");
    }
    sql.push_str(" ORDER BY txn_date DESC, id DESC");

    let mut q = sqlx::query_as::<_, Transaction>(&sql);
    if let Some(m) = &month {
        q = q.bind(m.clone());
    }
    if let Some(id) = member_id {
        q = q.bind(id);
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

/// Tick-sheet for a given month (YYYY-MM):
/// one row per active member, with paid/unpaid status and receipt details.
#[tauri::command]
pub async fn get_tick_sheet(
    pool: State<'_, SqlitePool>,
    month: String,
) -> Result<Vec<TickRow>, String> {
    sqlx::query_as::<_, TickRow>(
        "SELECT m.id                              AS member_id,
                m.member_code                     AS member_code,
                m.name                            AS name,
                m.fixed_monthly_amount            AS expected,
                COALESCE(t.amount, 0)             AS paid,
                COALESCE(t.penalty, 0)            AS penalty,
                CASE WHEN t.id IS NOT NULL THEN 1 ELSE 0 END AS is_paid,
                t.txn_date                        AS paid_date,
                t.receipt_no                      AS receipt_no
         FROM members m
         LEFT JOIN transactions t
                ON t.member_id = m.id
               AND t.month_for = ?
         WHERE m.is_active = 1
         ORDER BY m.member_code ASC",
    )
    .bind(&month)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

/// Active members who have NOT recorded a transaction for the given month.
#[tauri::command]
pub async fn get_defaulters(
    pool: State<'_, SqlitePool>,
    month: String,
) -> Result<Vec<Member>, String> {
    sqlx::query_as::<_, Member>(
        "SELECT m.id, m.member_code, m.name, m.phone, m.photo_path, m.category,
                m.join_date, m.savings_term_months, m.fixed_monthly_amount,
                m.is_active, m.created_at
         FROM members m
         WHERE m.is_active = 1
           AND NOT EXISTS (
               SELECT 1 FROM transactions t
               WHERE t.member_id = m.id AND t.month_for = ?
           )
         ORDER BY m.name ASC",
    )
    .bind(&month)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}
