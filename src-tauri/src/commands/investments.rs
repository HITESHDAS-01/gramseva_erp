use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Investment {
    pub id: i64,
    // SQL column is `type` (a Rust keyword). Map to `kind` on Rust + JS side.
    #[sqlx(rename = "type")]
    #[serde(rename = "type")]
    pub kind: String,
    pub description: String,
    pub invested_amount: f64,
    pub expected_return: Option<f64>,
    pub start_date: String,
    pub maturity_date: Option<String>,
    pub status: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Return {
    pub id: i64,
    pub investment_id: i64,
    pub return_date: String,
    pub amount: f64,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateInvestmentInput {
    #[serde(rename = "type")]
    pub kind: String,
    pub description: String,
    pub invested_amount: f64,
    pub expected_return: Option<f64>,
    pub start_date: String,
    pub maturity_date: Option<String>,
    pub notes: Option<String>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct InvestmentReturnInput {
    pub investment_id: i64,
    pub return_date: String,         // YYYY-MM-DD
    pub amount: f64,
    pub notes: Option<String>,
    pub account_id: Option<i64>,     // defaults to 1 (Cash in Hand)
    pub recorded_by: Option<i64>,
}

const INVESTMENT_COLS: &str =
    "id, type, description, invested_amount, expected_return, start_date, \
     maturity_date, status, notes, created_at";

#[tauri::command]
pub async fn get_investments(
    pool: State<'_, SqlitePool>,
    status: Option<String>,
) -> Result<Vec<Investment>, String> {
    let mut sql = format!("SELECT {INVESTMENT_COLS} FROM investments WHERE 1=1");
    if status.is_some() {
        sql.push_str(" AND status = ?");
    }
    sql.push_str(" ORDER BY start_date DESC, id DESC");

    let mut q = sqlx::query_as::<_, Investment>(&sql);
    if let Some(s) = &status {
        q = q.bind(s.clone());
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn create_investment(
    pool: State<'_, SqlitePool>,
    data: CreateInvestmentInput,
) -> Result<Investment, String> {
    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO investments
            (type, description, invested_amount, expected_return,
             start_date, maturity_date, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
         RETURNING id, created_at",
    )
    .bind(&data.kind)
    .bind(&data.description)
    .bind(data.invested_amount)
    .bind(data.expected_return)
    .bind(&data.start_date)
    .bind(&data.maturity_date)
    .bind(&data.notes)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let investment = Investment {
        id: row.0,
        kind: data.kind,
        description: data.description,
        invested_amount: data.invested_amount,
        expected_return: data.expected_return,
        start_date: data.start_date,
        maturity_date: data.maturity_date,
        status: "active".to_string(),
        notes: data.notes,
        created_at: row.1,
    };

    let snapshot = serde_json::to_string(&investment).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('investments', ?, 'INSERT', ?, ?)",
    )
    .bind(investment.id)
    .bind(&snapshot)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(investment)
}

/// Record a return on an investment. Atomically:
///   1. inserts investment_returns row,
///   2. mirrors as cashbook `income` (money flows back to Cash in Hand by default),
///   3. writes audit_log.
#[tauri::command]
pub async fn record_investment_return(
    pool: State<'_, SqlitePool>,
    data: InvestmentReturnInput,
) -> Result<Return, String> {
    let account_id = data.account_id.unwrap_or(1);

    // Resolve investment description for cashbook narration.
    let inv_row: Option<(String, String)> = sqlx::query_as(
        "SELECT description, type FROM investments WHERE id = ?",
    )
    .bind(data.investment_id)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;
    let (description, inv_kind) = inv_row.ok_or_else(|| "investment not found".to_string())?;

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO investment_returns
            (investment_id, return_date, amount, notes)
         VALUES (?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.investment_id)
    .bind(&data.return_date)
    .bind(data.amount)
    .bind(&data.notes)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("return insert error: {e}"))?;

    let ret = Return {
        id: row.0,
        investment_id: data.investment_id,
        return_date: data.return_date.clone(),
        amount: data.amount,
        notes: data.notes.clone(),
        created_at: row.1,
    };

    let narration = format!("Investment return — {inv_kind}: {description}");
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, ?, 'income', ?, 'investment_return', ?, 'investment_return', ?, ?)",
    )
    .bind(&ret.return_date)
    .bind(account_id)
    .bind(ret.amount)
    .bind(ret.id)
    .bind(&narration)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    let snapshot = serde_json::to_string(&ret).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('investment_returns', ?, 'INSERT', ?, ?)",
    )
    .bind(ret.id)
    .bind(&snapshot)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("audit insert error: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;
    Ok(ret)
}
