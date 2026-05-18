use sqlx::SqlitePool;

/// All migration SQL files, embedded at compile time and applied in order.
/// Adding a new migration: drop a file in `db/migrations/` and append it here.
const MIGRATIONS: &[(&str, &str)] = &[
    ("001_core",         include_str!("../../../db/migrations/001_core.sql")),
    ("002_loans",        include_str!("../../../db/migrations/002_loans.sql")),
    ("003_cashbook",     include_str!("../../../db/migrations/003_cashbook.sql")),
    ("004_customers",    include_str!("../../../db/migrations/004_customers.sql")),
    ("005_lender_loans", include_str!("../../../db/migrations/005_lender_loans.sql")),
    ("006_financer",     include_str!("../../../db/migrations/006_financer.sql")),
    ("007_collections",  include_str!("../../../db/migrations/007_collections.sql")),
];

/// Run every embedded migration in order, skipping any already-applied ones.
/// State is tracked in a `schema_migrations` table created on first run.
///
/// Takes `SqlitePool` by value (cheap — internally `Arc`) rather than `&SqlitePool`
/// so the returned future doesn't hold a borrow with a caller-bound lifetime.
/// That matters when this is called transitively from a `#[tauri::command]`
/// async fn (`commands::profiles::create_profile`), which demands `Send + 'static`
/// for the whole futures chain. A `&SqlitePool` borrow can't satisfy "for any
/// lifetime" universal quantification, but an owned pool can.
pub async fn run_migrations(pool: SqlitePool) -> Result<(), String> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            name       TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        )",
    )
    .execute(&pool)
    .await
    .map_err(|e| format!("failed to create schema_migrations table: {e}"))?;

    for (name, sql) in MIGRATIONS {
        let already: Option<(String,)> =
            sqlx::query_as("SELECT name FROM schema_migrations WHERE name = ?")
                .bind(name)
                .fetch_optional(&pool)
                .await
                .map_err(|e| format!("failed to check migration {name}: {e}"))?;
        if already.is_some() {
            continue;
        }

        let mut tx = pool
            .begin()
            .await
            .map_err(|e| format!("failed to begin tx for {name}: {e}"))?;

        // SQLite-friendly: execute the whole file as one batch.
        sqlx::raw_sql(sql)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("migration {name} failed: {e}"))?;

        sqlx::query("INSERT INTO schema_migrations (name) VALUES (?)")
            .bind(name)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("failed to record migration {name}: {e}"))?;

        tx.commit()
            .await
            .map_err(|e| format!("failed to commit migration {name}: {e}"))?;
    }

    Ok(())
}
