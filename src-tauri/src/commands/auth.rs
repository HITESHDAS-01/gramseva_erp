use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AuthUser {
    pub id: i64,
    pub name: String,
    pub username: String,
    pub role: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct User {
    pub id: i64,
    pub name: String,
    pub username: String,
    pub role: String,
    pub is_active: i64,
    pub created_at: String,
}

/// Verify a user's PIN. Returns the AuthUser projection (no pin_hash) on success.
/// Errors are intentionally generic ("invalid credentials") to avoid leaking
/// which side of the credential pair was wrong.
#[tauri::command]
pub async fn verify_pin(
    pool: State<'_, SqlitePool>,
    username: String,
    pin: String,
) -> Result<AuthUser, String> {
    let row: Option<(i64, String, String, String, String, i64)> = sqlx::query_as(
        "SELECT id, name, username, role, pin_hash, is_active FROM users WHERE username = ?",
    )
    .bind(&username)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (id, name, db_username, role, pin_hash, is_active) =
        row.ok_or_else(|| "invalid credentials".to_string())?;

    if is_active == 0 {
        return Err("user is disabled".to_string());
    }

    let ok = bcrypt::verify(&pin, &pin_hash).map_err(|e| format!("verify error: {e}"))?;
    if !ok {
        return Err("invalid credentials".to_string());
    }

    Ok(AuthUser {
        id,
        name,
        username: db_username,
        role,
    })
}

#[tauri::command]
pub async fn change_pin(
    pool: State<'_, SqlitePool>,
    username: String,
    old_pin: String,
    new_pin: String,
) -> Result<bool, String> {
    if new_pin.len() < 4 {
        return Err("new pin must be at least 4 characters".to_string());
    }

    let row: Option<(i64, String)> =
        sqlx::query_as("SELECT id, pin_hash FROM users WHERE username = ? AND is_active = 1")
            .bind(&username)
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let (id, pin_hash) = row.ok_or_else(|| "user not found".to_string())?;
    let ok = bcrypt::verify(&old_pin, &pin_hash).map_err(|e| format!("verify error: {e}"))?;
    if !ok {
        return Err("old pin incorrect".to_string());
    }

    let new_hash = bcrypt::hash(&new_pin, bcrypt::DEFAULT_COST)
        .map_err(|e| format!("hash error: {e}"))?;
    sqlx::query("UPDATE users SET pin_hash = ? WHERE id = ?")
        .bind(&new_hash)
        .bind(id)
        .execute(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    Ok(true)
}

#[derive(Debug, Deserialize)]
pub struct CreateUserInput {
    pub name: String,
    pub username: String,
    pub pin: String,
    pub role: String,
    pub performed_by: Option<i64>,
}

#[tauri::command]
pub async fn create_user(
    pool: State<'_, SqlitePool>,
    data: CreateUserInput,
) -> Result<User, String> {
    if data.pin.len() < 4 {
        return Err("pin must be at least 4 characters".to_string());
    }
    let hash = bcrypt::hash(&data.pin, bcrypt::DEFAULT_COST)
        .map_err(|e| format!("hash error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO users (name, username, pin_hash, role)
         VALUES (?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&data.name)
    .bind(&data.username)
    .bind(&hash)
    .bind(&data.role)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let user = User {
        id: row.0,
        name: data.name,
        username: data.username,
        role: data.role,
        is_active: 1,
        created_at: row.1,
    };

    // Audit log — never include pin_hash in the snapshot
    let snapshot = serde_json::json!({
        "id":         user.id,
        "name":       user.name,
        "username":   user.username,
        "role":       user.role,
        "is_active":  user.is_active,
        "created_at": user.created_at,
    })
    .to_string();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('users', ?, 'INSERT', ?, ?)",
    )
    .bind(user.id)
    .bind(&snapshot)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(user)
}

#[tauri::command]
pub async fn list_users(pool: State<'_, SqlitePool>) -> Result<Vec<User>, String> {
    sqlx::query_as::<_, User>(
        "SELECT id, name, username, role, is_active, created_at FROM users ORDER BY id ASC",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn toggle_user_active(
    pool: State<'_, SqlitePool>,
    user_id: i64,
    performed_by: Option<i64>,
) -> Result<bool, String> {
    let row: Option<(i64,)> = sqlx::query_as("SELECT is_active FROM users WHERE id = ?")
        .bind(user_id)
        .fetch_optional(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    let (current,) = row.ok_or_else(|| "user not found".to_string())?;
    let new_val: i64 = if current == 0 { 1 } else { 0 };

    sqlx::query("UPDATE users SET is_active = ? WHERE id = ?")
        .bind(new_val)
        .bind(user_id)
        .execute(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, old_values, new_values, performed_by)
         VALUES ('users', ?, 'UPDATE', ?, ?, ?)",
    )
    .bind(user_id)
    .bind(serde_json::json!({ "is_active": current }).to_string())
    .bind(serde_json::json!({ "is_active": new_val }).to_string())
    .bind(performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(new_val == 1)
}
