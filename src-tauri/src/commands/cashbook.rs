use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Account {
    pub id: i64,
    pub name: String,
    // SQL column is named `type`. Map it to `kind` in Rust/JS to dodge the keyword.
    #[sqlx(rename = "type")]
    #[serde(rename = "type")]
    pub kind: String,
    pub account_no: Option<String>,
    pub opening_bal: f64,
    pub is_active: i64,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct CashEntry {
    pub id: i64,
    pub entry_date: String,
    pub account_id: i64,
    #[sqlx(rename = "type")]
    #[serde(rename = "type")]
    pub kind: String,            // 'income' | 'expense'
    pub amount: f64,
    pub category: String,
    pub ref_id: Option<i64>,
    pub ref_type: Option<String>,
    pub narration: String,
    pub recorded_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct CashEntryWithBalance {
    #[serde(flatten)]
    pub entry: CashEntry,
    pub running_balance: f64,
}

#[derive(Debug, Deserialize)]
pub struct CreateAccountInput {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub account_no: Option<String>,
    pub opening_bal: Option<f64>,
}

#[tauri::command]
pub async fn get_accounts(pool: State<'_, SqlitePool>) -> Result<Vec<Account>, String> {
    sqlx::query_as::<_, Account>(
        "SELECT id, name, type, account_no, opening_bal, is_active, created_at
         FROM accounts WHERE is_active = 1 ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

/// Cashbook entries with a Rust-computed running balance.
/// Running balance starts at the account's opening_bal (if exactly one account is
/// filtered) or 0 when listing across all accounts. Entries are returned in
/// chronological order so the balance column reads top-to-bottom.
#[tauri::command]
pub async fn get_cashbook(
    pool: State<'_, SqlitePool>,
    account_id: Option<i64>,
    from_date: Option<String>,
    to_date: Option<String>,
) -> Result<Vec<CashEntryWithBalance>, String> {
    let mut sql = String::from(
        "SELECT id, entry_date, account_id, type, amount, category, ref_id, ref_type,
                narration, recorded_by, created_at
         FROM cashbook WHERE 1=1",
    );
    if account_id.is_some() {
        sql.push_str(" AND account_id = ?");
    }
    if from_date.is_some() {
        sql.push_str(" AND entry_date >= ?");
    }
    if to_date.is_some() {
        sql.push_str(" AND entry_date <= ?");
    }
    sql.push_str(" ORDER BY entry_date ASC, id ASC");

    let mut q = sqlx::query_as::<_, CashEntry>(&sql);
    if let Some(a) = account_id {
        q = q.bind(a);
    }
    if let Some(d) = &from_date {
        q = q.bind(d.clone());
    }
    if let Some(d) = &to_date {
        q = q.bind(d.clone());
    }
    let entries = q
        .fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    // Seed running balance with opening_bal only when listing for a single account.
    let mut balance: f64 = match account_id {
        Some(a) => {
            let row: Option<(f64,)> =
                sqlx::query_as("SELECT opening_bal FROM accounts WHERE id = ?")
                    .bind(a)
                    .fetch_optional(&*pool)
                    .await
                    .map_err(|e| format!("db error: {e}"))?;
            row.map(|(v,)| v).unwrap_or(0.0)
        }
        None => 0.0,
    };

    let mut out = Vec::with_capacity(entries.len());
    for entry in entries {
        balance += match entry.kind.as_str() {
            "income" => entry.amount,
            "expense" => -entry.amount,
            _ => 0.0,
        };
        out.push(CashEntryWithBalance {
            entry,
            running_balance: balance,
        });
    }
    Ok(out)
}

/// Current balance for an account: opening_bal + Σ(income) − Σ(expense).
#[tauri::command]
pub async fn get_account_balance(
    pool: State<'_, SqlitePool>,
    account_id: i64,
) -> Result<f64, String> {
    let opening_row: Option<(f64,)> =
        sqlx::query_as("SELECT opening_bal FROM accounts WHERE id = ?")
            .bind(account_id)
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let opening = opening_row
        .map(|(v,)| v)
        .ok_or_else(|| "account not found".to_string())?;

    let (income,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM cashbook
         WHERE account_id = ? AND type = 'income'",
    )
    .bind(account_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (expense,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM cashbook
         WHERE account_id = ? AND type = 'expense'",
    )
    .bind(account_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(opening + income - expense)
}

#[tauri::command]
pub async fn create_account(
    pool: State<'_, SqlitePool>,
    data: CreateAccountInput,
) -> Result<Account, String> {
    let opening = data.opening_bal.unwrap_or(0.0);
    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO accounts (name, type, account_no, opening_bal)
         VALUES (?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&data.name)
    .bind(&data.kind)
    .bind(&data.account_no)
    .bind(opening)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(Account {
        id: row.0,
        name: data.name,
        kind: data.kind,
        account_no: data.account_no,
        opening_bal: opening,
        is_active: 1,
        created_at: row.1,
    })
}
