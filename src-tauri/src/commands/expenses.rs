use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Expense {
    pub id: i64,
    pub expense_date: String,
    pub category_id: i64,
    pub amount: f64,
    pub paid_from: i64,
    pub description: Option<String>,
    pub receipt_no: Option<String>,
    pub recorded_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Category {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateExpenseInput {
    pub expense_date: String,        // YYYY-MM-DD
    pub category_id: i64,
    pub amount: f64,
    pub paid_from: i64,              // account_id
    pub description: Option<String>,
    pub receipt_no: Option<String>,
    pub recorded_by: Option<i64>,
}

/// Record an expense. Atomically:
///   1. inserts the expense row,
///   2. mirrors it as a cashbook `expense` entry against `paid_from` (money out),
///   3. writes audit_log.
#[tauri::command]
pub async fn create_expense(
    pool: State<'_, SqlitePool>,
    data: CreateExpenseInput,
) -> Result<Expense, String> {
    // Resolve category name once for the cashbook category field + narration.
    let category_row: Option<(String,)> =
        sqlx::query_as("SELECT name FROM expense_categories WHERE id = ?")
            .bind(data.category_id)
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let category_name = category_row
        .map(|(n,)| n)
        .ok_or_else(|| "expense category not found".to_string())?;

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO expenses
            (expense_date, category_id, amount, paid_from, description, receipt_no, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&data.expense_date)
    .bind(data.category_id)
    .bind(data.amount)
    .bind(data.paid_from)
    .bind(&data.description)
    .bind(&data.receipt_no)
    .bind(data.recorded_by)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("expense insert error: {e}"))?;

    let expense = Expense {
        id: row.0,
        expense_date: data.expense_date.clone(),
        category_id: data.category_id,
        amount: data.amount,
        paid_from: data.paid_from,
        description: data.description.clone(),
        receipt_no: data.receipt_no.clone(),
        recorded_by: data.recorded_by,
        created_at: row.1,
    };

    // Cashbook mirror (money out of paid_from).
    let narration = match &expense.description {
        Some(d) if !d.is_empty() => format!("{category_name}: {d}"),
        _ => category_name.clone(),
    };
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, ?, 'expense', ?, ?, ?, 'expense', ?, ?)",
    )
    .bind(&expense.expense_date)
    .bind(expense.paid_from)
    .bind(expense.amount)
    .bind(&category_name)
    .bind(expense.id)
    .bind(&narration)
    .bind(expense.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    // Audit log
    let snapshot = serde_json::to_string(&expense).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('expenses', ?, 'INSERT', ?, ?)",
    )
    .bind(expense.id)
    .bind(&snapshot)
    .bind(expense.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("audit insert error: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;
    Ok(expense)
}

#[tauri::command]
pub async fn get_expenses(
    pool: State<'_, SqlitePool>,
    from_date: Option<String>,
    to_date: Option<String>,
    category_id: Option<i64>,
) -> Result<Vec<Expense>, String> {
    let mut sql = String::from(
        "SELECT id, expense_date, category_id, amount, paid_from, description,
                receipt_no, recorded_by, created_at
         FROM expenses WHERE 1=1",
    );
    if from_date.is_some() {
        sql.push_str(" AND expense_date >= ?");
    }
    if to_date.is_some() {
        sql.push_str(" AND expense_date <= ?");
    }
    if category_id.is_some() {
        sql.push_str(" AND category_id = ?");
    }
    sql.push_str(" ORDER BY expense_date DESC, id DESC");

    let mut q = sqlx::query_as::<_, Expense>(&sql);
    if let Some(d) = &from_date {
        q = q.bind(d.clone());
    }
    if let Some(d) = &to_date {
        q = q.bind(d.clone());
    }
    if let Some(c) = category_id {
        q = q.bind(c);
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn get_expense_categories(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<Category>, String> {
    sqlx::query_as::<_, Category>(
        "SELECT id, name FROM expense_categories ORDER BY name ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn create_expense_category(
    pool: State<'_, SqlitePool>,
    name: String,
) -> Result<Category, String> {
    let row: (i64,) = sqlx::query_as(
        "INSERT INTO expense_categories (name) VALUES (?) RETURNING id",
    )
    .bind(&name)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(Category {
        id: row.0,
        name,
    })
}
