// Multi-organisation profile management.
//
// Each profile is an isolated SQLite database file in the app data dir.
// A small JSON registry at `<app_data>/profiles.json` tracks them and
// records which one is currently active. On startup, `db::connection`
// reads that registry to decide which db file to open.
//
// Switching profiles is implemented as **restart-on-switch**: we write the
// new active id to the registry and call `app.restart()`. The process
// relaunches and the new profile's pool is opened cleanly. This avoids
// having to wrap every command's `State<SqlitePool>` in a runtime swap.

use std::path::{Path, PathBuf};
use std::str::FromStr;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqlitePoolOptions};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::db;

const REGISTRY_FILENAME: &str = "profiles.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub db_filename: String,
    pub created_at: String,
    pub last_used: String,
    /// True for the currently-active profile (the one whose db is open).
    /// Set by `list_profiles` based on the registry — not stored per-profile.
    #[serde(default)]
    pub is_active: bool,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct Registry {
    #[serde(default)]
    active: Option<String>,
    #[serde(default)]
    profiles: Vec<StoredProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredProfile {
    id: String,
    name: String,
    db_filename: String,
    created_at: String,
    last_used: String,
}

// ── Public helpers used by `db::connection` on startup ──────────

/// Path to the profiles.json registry inside the app data dir.
pub fn registry_path(data_dir: &Path) -> PathBuf {
    data_dir.join(REGISTRY_FILENAME)
}

/// Load registry from disk. If the file doesn't exist or is malformed, returns
/// an empty registry — caller decides whether to create a default profile.
pub fn load_registry(data_dir: &Path) -> Registry {
    let path = registry_path(data_dir);
    match std::fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text).unwrap_or_default(),
        Err(_) => Registry::default(),
    }
}

fn save_registry(data_dir: &Path, registry: &Registry) -> Result<(), String> {
    let path = registry_path(data_dir);
    let json = serde_json::to_string_pretty(registry)
        .map_err(|e| format!("registry serialize error: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("registry write error: {e}"))
}

/// Decide which db filename `connection::create_pool` should open. If a profile
/// is marked active, returns its filename. Otherwise returns "default.db" — the
/// bootstrap db used during first-run before any profile has been registered.
pub fn active_db_filename(data_dir: &Path) -> String {
    let registry = load_registry(data_dir);
    if let Some(active_id) = &registry.active {
        if let Some(p) = registry.profiles.iter().find(|p| &p.id == active_id) {
            return p.db_filename.clone();
        }
    }
    "default.db".to_string()
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    Ok(dir)
}

fn now_rfc3339() -> String {
    Utc::now().to_rfc3339()
}

// ── Tauri commands ──────────────────────────────────────────────

#[tauri::command]
pub async fn list_profiles(app: AppHandle) -> Result<Vec<Profile>, String> {
    let dir = data_dir(&app)?;
    let registry = load_registry(&dir);
    let active_id = registry.active.clone();
    let mut out: Vec<Profile> = registry
        .profiles
        .into_iter()
        .map(|p| Profile {
            is_active: active_id.as_deref() == Some(p.id.as_str()),
            id: p.id,
            name: p.name,
            db_filename: p.db_filename,
            created_at: p.created_at,
            last_used: p.last_used,
        })
        .collect();
    // Most-recently-used first.
    out.sort_by(|a, b| b.last_used.cmp(&a.last_used));
    Ok(out)
}

/// Create a new profile.
///
/// First-ever profile: registers the existing `default.db` (the bootstrap db
/// that the running process is currently using) as the profile's data file.
/// This avoids having to rename/copy a db that has open connections.
///
/// Subsequent profiles: creates a fresh `{uuid}.db`, runs all migrations on it,
/// and registers it. The caller is expected to then call `switch_profile` to
/// activate it (which triggers a restart).
#[tauri::command]
pub async fn create_profile(app: AppHandle, org_name: String) -> Result<Profile, String> {
    // Owned String — no `&str` borrow held across the .await below. The Tauri
    // command macro requires the future to be Send + 'static, and a borrowed
    // &str from a function parameter can't satisfy that across an .await
    // boundary.
    let name: String = org_name.trim().to_string();
    if name.is_empty() {
        return Err("organisation name is required".into());
    }

    let dir = data_dir(&app)?;
    let mut registry = load_registry(&dir);
    let now = now_rfc3339();
    let id = Uuid::new_v4().to_string();

    let db_filename = if registry.profiles.is_empty() {
        // First profile: reuse the bootstrap db the app is already running on.
        // No migrations needed — they've already been applied to default.db.
        "default.db".to_string()
    } else {
        // Subsequent: fresh per-profile db. init_new_profile_db takes an
        // OWNED PathBuf (not &Path) so the future doesn't borrow a temporary
        // across .await — same Send + 'static reasoning as for `name` above.
        let filename = format!("{id}.db");
        init_new_profile_db(dir.join(&filename)).await?;
        filename
    };

    let stored = StoredProfile {
        id: id.clone(),
        name: name.clone(),
        db_filename: db_filename.clone(),
        created_at: now.clone(),
        last_used: now.clone(),
    };

    // First profile becomes active automatically; subsequent profiles need an
    // explicit switch_profile call (which restarts).
    if registry.active.is_none() {
        registry.active = Some(id.clone());
    }
    registry.profiles.push(stored);
    save_registry(&dir, &registry)?;

    Ok(Profile {
        id: id.clone(),
        name,
        db_filename,
        created_at: now.clone(),
        last_used: now,
        is_active: registry.active.as_deref() == Some(id.as_str()),
    })
}

#[tauri::command]
pub async fn delete_profile(app: AppHandle, profile_id: String) -> Result<bool, String> {
    let dir = data_dir(&app)?;
    let mut registry = load_registry(&dir);

    if registry.active.as_deref() == Some(profile_id.as_str()) {
        return Err(
            "cannot delete the currently active profile — switch to another profile first".into(),
        );
    }

    let idx = registry
        .profiles
        .iter()
        .position(|p| p.id == profile_id)
        .ok_or_else(|| "profile not found".to_string())?;
    let removed = registry.profiles.remove(idx);

    // Best-effort delete the db file. Failure to remove (file locked, etc.) is
    // not fatal — the registry entry is already gone so the profile won't show
    // up again.
    let db_path = dir.join(&removed.db_filename);
    let _ = std::fs::remove_file(&db_path);
    // Also try to clean up sqlite WAL sidecars.
    let _ = std::fs::remove_file(format!("{}-wal", db_path.display()));
    let _ = std::fs::remove_file(format!("{}-shm", db_path.display()));

    save_registry(&dir, &registry)?;
    Ok(true)
}

/// Mark a profile as active and restart the app. On the next start, the new
/// profile's db will be opened by `db::connection::create_pool`.
#[tauri::command]
pub async fn switch_profile(app: AppHandle, profile_id: String) -> Result<bool, String> {
    let dir = data_dir(&app)?;
    let mut registry = load_registry(&dir);

    let exists = registry.profiles.iter().any(|p| p.id == profile_id);
    if !exists {
        return Err("profile not found".into());
    }

    registry.active = Some(profile_id.clone());
    // Stamp last_used on the profile we're switching to.
    let now = now_rfc3339();
    for p in &mut registry.profiles {
        if p.id == profile_id {
            p.last_used = now.clone();
        }
    }
    save_registry(&dir, &registry)?;

    // restart() exits the current process and respawns the binary. The frontend
    // invoke() promise will reject when the process disappears — the JS caller
    // should swallow that error.
    app.restart();
    // restart() is documented as effectively divergent; this Ok exists so the
    // function still type-checks regardless of whether the API signature is
    // `() -> !` or `() -> ()` in the installed Tauri version.
    #[allow(unreachable_code)]
    Ok(true)
}

// ── Internals ────────────────────────────────────────────────────

// Takes PathBuf by value (not &Path) so the returned future doesn't borrow
// the caller's stack. This keeps the future Send + 'static, which the Tauri
// command macro requires when this is called from a #[tauri::command] fn.
async fn init_new_profile_db(path: PathBuf) -> Result<(), String> {
    let url = format!("sqlite://{}", path.to_string_lossy());
    let opts = SqliteConnectOptions::from_str(&url)
        .map_err(|e| format!("invalid sqlite url {url}: {e}"))?
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal);
    let pool: SqlitePool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(opts)
        .await
        .map_err(|e| format!("failed to open new profile db: {e}"))?;
    // run_migrations takes the pool by value; clone the Arc so we keep the
    // original to call pool.close() after migrations finish.
    db::run_migrations(pool.clone()).await?;
    pool.close().await;
    Ok(())
}
