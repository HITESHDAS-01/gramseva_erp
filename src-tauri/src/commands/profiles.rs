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
//
// IMPORTANT — async / sqlx boundary:
// These commands are deliberately pure JSON-file IO (no sqlx calls). Earlier
// versions had `create_profile` open a new pool + run migrations inline so
// the new profile's db was ready immediately. That caused
//   `error: implementation of `Executor` is not general enough`
// from sqlx's transaction lifetime escaping through the Tauri command macro's
// HRTB Send + 'static check. The fix: defer db creation until the next process
// boot. When `switch_profile` restarts the app, `db::connection::create_pool`
// opens the new profile's db file with `create_if_missing(true)` and
// `db::run_migrations` runs against it — same code path as cold boot on the
// default profile. No sqlx work inside any Tauri command means no lifetime
// gymnastics.

use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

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

// All four commands below are deliberately synchronous — they're pure JSON
// + filesystem IO with no .await. Sync `#[tauri::command]` fns sidestep the
// `Send + 'static` future check entirely, which is what bit the original
// async create_profile (see the long comment at the top of this file).

#[tauri::command]
pub fn list_profiles(app: AppHandle) -> Result<Vec<Profile>, String> {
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
/// **Important:** this only writes to `profiles.json`. It does NOT create or
/// migrate the per-profile sqlite file. That happens on the next process boot,
/// when `db::connection::create_pool` opens the active profile's db with
/// `create_if_missing(true)` and `db::run_migrations` runs against it — the
/// same code path used for the default profile on cold start.
///
/// Why: the previous design called sqlx inside this command, which meant
/// holding sqlx Transaction borrows (`&mut SqliteConnection`) across `.await`
/// boundaries. Tauri's `#[command]` macro requires the future to be `Send +
/// 'static` "for any lifetime", and sqlx's Transaction is only Send for "some
/// specific lifetime" — causing
///   `error: implementation of `Executor` is not general enough`
/// at compile time. Keeping this function purely synchronous JSON IO sidesteps
/// the whole class of HRTB issues.
///
/// First-ever profile: reuses the bootstrap `default.db` (already migrated by
/// the lib.rs startup hook on first boot). Subsequent profiles: assigns a fresh
/// `{uuid}.db` filename — the file itself is created lazily when the user
/// switches to it (restart → startup migrations).
#[tauri::command]
pub fn create_profile(app: AppHandle, org_name: String) -> Result<Profile, String> {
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
        "default.db".to_string()
    } else {
        // Subsequent: per-profile db file. Created lazily on next app boot.
        format!("{id}.db")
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
pub fn delete_profile(app: AppHandle, profile_id: String) -> Result<bool, String> {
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
/// profile's db will be opened by `db::connection::create_pool` (which also
/// creates the file and runs migrations if this is the profile's first boot).
#[tauri::command]
pub fn switch_profile(app: AppHandle, profile_id: String) -> Result<bool, String> {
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

// Per-profile db creation + migration happens at app startup (lib.rs setup
// hook), not in any Tauri command. See create_profile docs above for the why.
