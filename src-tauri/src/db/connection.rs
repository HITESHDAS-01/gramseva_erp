use std::str::FromStr;

use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqlitePoolOptions};
use tauri::{AppHandle, Manager};

use crate::commands::profiles;

/// Resolve the SQLite file path for the *currently active* profile.
///
/// On first run (no `profiles.json` registry yet) this returns the bootstrap
/// db `default.db`. The Setup wizard then calls `create_profile`, which
/// registers `default.db` as the first profile. Subsequent profile switches
/// point this resolver at `{uuid}.db` files.
fn db_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&data_dir)
        .map_err(|e| format!("failed to create app data dir {}: {e}", data_dir.display()))?;
    let filename = profiles::active_db_filename(&data_dir);
    Ok(data_dir.join(filename))
}

/// Open (or create) the SQLite database for the active profile and return a
/// connection pool. WAL journal + foreign-key enforcement are enabled.
pub async fn create_pool(app: &AppHandle) -> Result<SqlitePool, String> {
    let path = db_path(app)?;
    let url = format!("sqlite://{}", path.to_string_lossy());

    let opts = SqliteConnectOptions::from_str(&url)
        .map_err(|e| format!("invalid sqlite url {url}: {e}"))?
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal);

    SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await
        .map_err(|e| format!("failed to open sqlite at {}: {e}", path.display()))
}
