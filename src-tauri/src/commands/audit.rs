use serde::Serialize;
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, FromRow, Clone)]
pub struct AuditEntry {
    pub id: i64,
    pub table_name: String,
    pub record_id: i64,
    pub action: String,
    pub old_values: Option<String>,
    pub new_values: Option<String>,
    pub performed_by: Option<i64>,
    pub performed_at: String,
    /// Populated by `get_recent_activity` via JOIN with users; None otherwise.
    pub performer_name: Option<String>,
}

const AUDIT_COLS_BASE: &str =
    "a.id, a.table_name, a.record_id, a.action, a.old_values, a.new_values, \
     a.performed_by, a.performed_at";

/// Audit log with optional filters. Returns most-recent first.
#[tauri::command]
pub async fn get_audit_log(
    pool: State<'_, SqlitePool>,
    table_name: Option<String>,
    record_id: Option<i64>,
    limit: Option<i64>,
) -> Result<Vec<AuditEntry>, String> {
    let lim = limit.unwrap_or(100).clamp(1, 1000);

    let mut sql = format!(
        "SELECT {AUDIT_COLS_BASE}, NULL AS performer_name FROM audit_log a WHERE 1=1"
    );
    if table_name.is_some() {
        sql.push_str(" AND a.table_name = ?");
    }
    if record_id.is_some() {
        sql.push_str(" AND a.record_id = ?");
    }
    sql.push_str(" ORDER BY a.performed_at DESC, a.id DESC LIMIT ?");

    let mut q = sqlx::query_as::<_, AuditEntry>(&sql);
    if let Some(t) = &table_name {
        q = q.bind(t.clone());
    }
    if let Some(r) = record_id {
        q = q.bind(r);
    }
    q = q.bind(lim);

    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

/// Last N audit entries across all tables, with the performer's name joined in.
#[tauri::command]
pub async fn get_recent_activity(
    pool: State<'_, SqlitePool>,
    limit: Option<i64>,
) -> Result<Vec<AuditEntry>, String> {
    let lim = limit.unwrap_or(20).clamp(1, 200);

    let sql = format!(
        "SELECT {AUDIT_COLS_BASE}, u.name AS performer_name
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.performed_by
         ORDER BY a.performed_at DESC, a.id DESC
         LIMIT ?"
    );

    sqlx::query_as::<_, AuditEntry>(&sql)
        .bind(lim)
        .fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}
