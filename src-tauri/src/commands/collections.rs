use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Route {
    pub id: i64,
    pub name: String,
    pub area: Option<String>,
    pub agent_id: Option<i64>,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct CollectionSheet {
    pub id: i64,
    pub sheet_date: String,
    pub route_id: Option<i64>,
    pub agent_id: Option<i64>,
    pub freq: String,
    pub total_due: f64,
    pub total_collected: f64,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct CollectionEntry {
    pub id: i64,
    pub sheet_id: i64,
    pub loan_id: i64,
    pub loan_type: String,
    pub customer_id: i64,
    pub amount_due: f64,
    pub amount_paid: f64,
    pub is_collected: i64,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize, FromRow, Clone)]
pub struct CollectionEntryView {
    #[sqlx(flatten)]
    pub entry: CollectionEntry,
    pub customer_name: String,
    pub customer_phone: Option<String>,
    pub loan_no: String,
}

#[derive(Debug, Serialize)]
pub struct SheetWithEntries {
    pub sheet: CollectionSheet,
    pub entries: Vec<CollectionEntryView>,
}

#[derive(Debug, Serialize)]
pub struct DailySummary {
    pub date: String,
    pub total_due: f64,
    pub total_collected: f64,
    pub sheets_count: i64,
    pub entries_count: i64,
    pub collected_count: i64,
}

// ── Routes ───────────────────────────────────────────────────────

#[tauri::command]
pub async fn get_routes(pool: State<'_, SqlitePool>) -> Result<Vec<Route>, String> {
    sqlx::query_as::<_, Route>(
        "SELECT id, name, area, agent_id, notes, created_at
         FROM collection_routes ORDER BY name ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn create_route(
    pool: State<'_, SqlitePool>,
    name: String,
    area: Option<String>,
    agent_id: Option<i64>,
) -> Result<Route, String> {
    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO collection_routes (name, area, agent_id)
         VALUES (?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&name)
    .bind(&area)
    .bind(agent_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(Route {
        id: row.0,
        name,
        area,
        agent_id,
        notes: None,
        created_at: row.1,
    })
}

// ── Sheets ───────────────────────────────────────────────────────

/// Generate a fresh collection sheet for the given route + date. Populates
/// entries by walking customer_loans assigned to this route whose
/// collection_freq matches and which have at least one unpaid schedule row
/// due on/before `date`. Each loan contributes one entry with the earliest
/// unpaid installment's amount.
#[tauri::command]
pub async fn generate_collection_sheet(
    pool: State<'_, SqlitePool>,
    route_id: i64,
    date: String,
    freq: String,
) -> Result<CollectionSheet, String> {
    // Reuse an existing open sheet if one already exists for this route+date+freq,
    // so generating twice in a row doesn't create duplicates.
    let existing: Option<(i64,)> = sqlx::query_as(
        "SELECT id FROM collection_sheets
         WHERE sheet_date = ? AND route_id = ? AND freq = ? AND status = 'open'",
    )
    .bind(&date)
    .bind(route_id)
    .bind(&freq)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let sheet_id = match existing {
        Some((id,)) => id,
        None => {
            let row: (i64,) = sqlx::query_as(
                "INSERT INTO collection_sheets (sheet_date, route_id, freq, status)
                 VALUES (?, ?, ?, 'open')
                 RETURNING id",
            )
            .bind(&date)
            .bind(route_id)
            .bind(&freq)
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("sheet insert error: {e}"))?;
            row.0
        }
    };

    // Pull customer_loans on this route matching the frequency. For each,
    // find the earliest unpaid schedule row due on/before the sheet date.
    let rows: Vec<(i64, i64, f64)> = sqlx::query_as(
        "SELECT cl.id, cl.customer_id, COALESCE(
             (SELECT s.total_due FROM customer_loan_schedule s
              WHERE s.loan_id = cl.id AND s.is_paid = 0 AND s.due_date <= ?
              ORDER BY s.installment_no ASC LIMIT 1),
             0)
         FROM customer_loans cl
         JOIN customer_routes cr ON cr.customer_id = cl.customer_id
         WHERE cr.route_id = ?
           AND cl.status = 'active'
           AND cl.collection_freq = ?",
    )
    .bind(&date)
    .bind(route_id)
    .bind(&freq)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("loans lookup error: {e}"))?;

    let mut total_due = 0.0;
    for (loan_id, customer_id, amount_due) in &rows {
        if *amount_due <= 0.0 {
            continue;
        }
        // Skip if an entry for this loan already exists on this sheet (re-gen safety).
        let exists: Option<(i64,)> = sqlx::query_as(
            "SELECT id FROM collection_sheet_entries
             WHERE sheet_id = ? AND loan_id = ? AND loan_type = 'customer_loan'",
        )
        .bind(sheet_id)
        .bind(loan_id)
        .fetch_optional(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;
        if exists.is_some() {
            continue;
        }

        sqlx::query(
            "INSERT INTO collection_sheet_entries
                (sheet_id, loan_id, loan_type, customer_id, amount_due)
             VALUES (?, ?, 'customer_loan', ?, ?)",
        )
        .bind(sheet_id)
        .bind(loan_id)
        .bind(customer_id)
        .bind(amount_due)
        .execute(&*pool)
        .await
        .map_err(|e| format!("entry insert error: {e}"))?;
        total_due += amount_due;
    }

    sqlx::query("UPDATE collection_sheets SET total_due = ? WHERE id = ?")
        .bind(total_due)
        .bind(sheet_id)
        .execute(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    sqlx::query_as::<_, CollectionSheet>(
        "SELECT id, sheet_date, route_id, agent_id, freq, total_due, total_collected, status, created_at
         FROM collection_sheets WHERE id = ?",
    )
    .bind(sheet_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn get_collection_sheet(
    pool: State<'_, SqlitePool>,
    sheet_id: i64,
) -> Result<SheetWithEntries, String> {
    let sheet = sqlx::query_as::<_, CollectionSheet>(
        "SELECT id, sheet_date, route_id, agent_id, freq, total_due, total_collected, status, created_at
         FROM collection_sheets WHERE id = ?",
    )
    .bind(sheet_id)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?
    .ok_or_else(|| "sheet not found".to_string())?;

    let entries = sqlx::query_as::<_, CollectionEntryView>(
        "SELECT e.id, e.sheet_id, e.loan_id, e.loan_type, e.customer_id,
                e.amount_due, e.amount_paid, e.is_collected, e.notes,
                c.name AS customer_name,
                c.phone AS customer_phone,
                CASE WHEN e.loan_type = 'financer_loan'
                     THEN (SELECT loan_no FROM financer_loans WHERE id = e.loan_id)
                     ELSE (SELECT loan_no FROM customer_loans WHERE id = e.loan_id)
                END AS loan_no
         FROM collection_sheet_entries e
         JOIN customers c ON c.id = e.customer_id
         WHERE e.sheet_id = ?
         ORDER BY e.id ASC",
    )
    .bind(sheet_id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(SheetWithEntries { sheet, entries })
}

#[tauri::command]
pub async fn mark_collected(
    pool: State<'_, SqlitePool>,
    entry_id: i64,
    amount: f64,
) -> Result<CollectionEntry, String> {
    sqlx::query(
        "UPDATE collection_sheet_entries
         SET amount_paid = ?, is_collected = 1
         WHERE id = ?",
    )
    .bind(amount)
    .bind(entry_id)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    // Bump the sheet's total_collected.
    sqlx::query(
        "UPDATE collection_sheets SET total_collected = (
            SELECT COALESCE(SUM(amount_paid), 0.0)
            FROM collection_sheet_entries
            WHERE sheet_id = collection_sheets.id
         )
         WHERE id = (SELECT sheet_id FROM collection_sheet_entries WHERE id = ?)",
    )
    .bind(entry_id)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    sqlx::query_as::<_, CollectionEntry>(
        "SELECT id, sheet_id, loan_id, loan_type, customer_id,
                amount_due, amount_paid, is_collected, notes
         FROM collection_sheet_entries WHERE id = ?",
    )
    .bind(entry_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn submit_sheet(
    pool: State<'_, SqlitePool>,
    sheet_id: i64,
) -> Result<CollectionSheet, String> {
    sqlx::query("UPDATE collection_sheets SET status = 'submitted' WHERE id = ?")
        .bind(sheet_id)
        .execute(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    sqlx::query_as::<_, CollectionSheet>(
        "SELECT id, sheet_date, route_id, agent_id, freq, total_due, total_collected, status, created_at
         FROM collection_sheets WHERE id = ?",
    )
    .bind(sheet_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn get_daily_summary(
    pool: State<'_, SqlitePool>,
    date: String,
) -> Result<DailySummary, String> {
    let (sheets_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM collection_sheets WHERE sheet_date = ?")
            .bind(&date)
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let (total_due, total_collected): (f64, f64) = sqlx::query_as(
        "SELECT COALESCE(SUM(total_due), 0.0), COALESCE(SUM(total_collected), 0.0)
         FROM collection_sheets WHERE sheet_date = ?",
    )
    .bind(&date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (entries_count, collected_count): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*), COALESCE(SUM(is_collected), 0.0)
         FROM collection_sheet_entries e
         JOIN collection_sheets s ON s.id = e.sheet_id
         WHERE s.sheet_date = ?",
    )
    .bind(&date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(DailySummary {
        date,
        total_due,
        total_collected,
        sheets_count,
        entries_count,
        collected_count,
    })
}
