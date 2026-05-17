use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use super::transactions::Transaction;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Member {
    pub id: i64,
    pub member_code: String,
    pub name: String,
    pub phone: Option<String>,
    pub photo_path: Option<String>,
    pub category: Option<String>,
    pub join_date: String,
    pub savings_term_months: i64,
    pub fixed_monthly_amount: f64,
    pub is_active: i64,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateMemberInput {
    pub member_code: String,
    pub name: String,
    pub phone: Option<String>,
    pub photo_path: Option<String>,
    pub category: Option<String>,
    pub join_date: String,
    pub savings_term_months: Option<i64>,
    pub fixed_monthly_amount: Option<f64>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMemberInput {
    pub name: Option<String>,
    pub phone: Option<String>,
    pub photo_path: Option<String>,
    pub category: Option<String>,
    pub savings_term_months: Option<i64>,
    pub fixed_monthly_amount: Option<f64>,
    pub is_active: Option<i64>,
    pub performed_by: Option<i64>,
}

/// Lightweight loan view embedded in MemberStatement.
/// The full loans.rs module will define a richer LoanDetail later.
#[derive(Debug, Serialize, FromRow, Clone)]
pub struct StatementLoan {
    pub id: i64,
    pub loan_no: String,
    pub amount: f64,
    pub interest_rate: f64,
    pub tenure_months: i64,
    pub disburse_date: Option<String>,
    pub status: String,
}

#[derive(Debug, Serialize)]
pub struct MemberStatement {
    pub member: Member,
    pub transactions: Vec<Transaction>,
    pub loans: Vec<StatementLoan>,
    pub total_saved: f64,
    pub total_penalty: f64,
}

#[derive(Debug, Serialize)]
pub struct ImportResult {
    pub success_count: i64,
    pub error_count: i64,
    pub errors: Vec<String>,
}

const MEMBER_COLS: &str =
    "id, member_code, name, phone, photo_path, category, join_date, \
     savings_term_months, fixed_monthly_amount, is_active, created_at";

#[tauri::command]
pub async fn get_members(
    pool: State<'_, SqlitePool>,
    search: Option<String>,
    category: Option<String>,
) -> Result<Vec<Member>, String> {
    let mut sql = format!("SELECT {MEMBER_COLS} FROM members WHERE 1=1");
    if search.is_some() {
        sql.push_str(" AND (name LIKE ? OR member_code LIKE ?)");
    }
    if category.is_some() {
        sql.push_str(" AND category = ?");
    }
    sql.push_str(" ORDER BY name ASC");

    let mut q = sqlx::query_as::<_, Member>(&sql);
    if let Some(s) = &search {
        let pat = format!("%{s}%");
        q = q.bind(pat.clone()).bind(pat);
    }
    if let Some(c) = &category {
        q = q.bind(c.clone());
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn get_member(pool: State<'_, SqlitePool>, id: i64) -> Result<Member, String> {
    let sql = format!("SELECT {MEMBER_COLS} FROM members WHERE id = ?");
    sqlx::query_as::<_, Member>(&sql)
        .bind(id)
        .fetch_optional(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?
        .ok_or_else(|| "member not found".to_string())
}

#[tauri::command]
pub async fn create_member(
    pool: State<'_, SqlitePool>,
    data: CreateMemberInput,
) -> Result<Member, String> {
    let savings_term = data.savings_term_months.unwrap_or(24);
    let fixed_amount = data.fixed_monthly_amount.unwrap_or(0.0);

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO members
            (member_code, name, phone, photo_path, category, join_date,
             savings_term_months, fixed_monthly_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&data.member_code)
    .bind(&data.name)
    .bind(&data.phone)
    .bind(&data.photo_path)
    .bind(&data.category)
    .bind(&data.join_date)
    .bind(savings_term)
    .bind(fixed_amount)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let member = Member {
        id: row.0,
        member_code: data.member_code,
        name: data.name,
        phone: data.phone,
        photo_path: data.photo_path,
        category: data.category,
        join_date: data.join_date,
        savings_term_months: savings_term,
        fixed_monthly_amount: fixed_amount,
        is_active: 1,
        created_at: row.1,
    };

    write_audit(&*pool, member.id, "INSERT", None, Some(&member), data.performed_by).await?;
    Ok(member)
}

#[tauri::command]
pub async fn update_member(
    pool: State<'_, SqlitePool>,
    id: i64,
    data: UpdateMemberInput,
) -> Result<Member, String> {
    let before = get_member(pool.clone(), id).await?;

    // COALESCE pattern: keep existing column if input field is None
    sqlx::query(
        "UPDATE members SET
            name                 = COALESCE(?, name),
            phone                = COALESCE(?, phone),
            photo_path           = COALESCE(?, photo_path),
            category             = COALESCE(?, category),
            savings_term_months  = COALESCE(?, savings_term_months),
            fixed_monthly_amount = COALESCE(?, fixed_monthly_amount),
            is_active            = COALESCE(?, is_active)
         WHERE id = ?",
    )
    .bind(&data.name)
    .bind(&data.phone)
    .bind(&data.photo_path)
    .bind(&data.category)
    .bind(data.savings_term_months)
    .bind(data.fixed_monthly_amount)
    .bind(data.is_active)
    .bind(id)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let after = get_member(pool.clone(), id).await?;
    write_audit(&*pool, id, "UPDATE", Some(&before), Some(&after), data.performed_by).await?;
    Ok(after)
}

#[tauri::command]
pub async fn delete_member(
    pool: State<'_, SqlitePool>,
    id: i64,
    performed_by: Option<i64>,
) -> Result<bool, String> {
    let before = get_member(pool.clone(), id).await?;

    sqlx::query("DELETE FROM members WHERE id = ?")
        .bind(id)
        .execute(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

    write_audit(&*pool, id, "DELETE", Some(&before), None, performed_by).await?;
    Ok(true)
}

#[tauri::command]
pub async fn get_member_statement(
    pool: State<'_, SqlitePool>,
    id: i64,
) -> Result<MemberStatement, String> {
    let member = get_member(pool.clone(), id).await?;

    let transactions: Vec<Transaction> = sqlx::query_as::<_, Transaction>(
        "SELECT id, member_id, receipt_no, txn_date, amount, penalty, month_for,
                notes, recorded_by, created_at
         FROM transactions
         WHERE member_id = ?
         ORDER BY txn_date DESC, id DESC",
    )
    .bind(id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let loans: Vec<StatementLoan> = sqlx::query_as::<_, StatementLoan>(
        "SELECT id, loan_no, amount, interest_rate, tenure_months, disburse_date, status
         FROM loans
         WHERE member_id = ?
         ORDER BY created_at DESC",
    )
    .bind(id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let total_saved: f64 = transactions.iter().map(|t| t.amount).sum();
    let total_penalty: f64 = transactions.iter().map(|t| t.penalty).sum();

    Ok(MemberStatement {
        member,
        transactions,
        loans,
        total_saved,
        total_penalty,
    })
}

/// Parse a CSV string and bulk-insert members.
///
/// Expected header (case-sensitive):
///   member_code,name,phone,category,join_date,savings_term_months,fixed_monthly_amount
///
/// Lines starting with `#` are treated as comments. Empty fields become NULL for
/// `phone`/`category`. Numeric fields default to 24 / 0.0 when blank. This is a
/// deliberately simple parser — quoted commas are NOT supported, so source
/// spreadsheets must be exported with simple comma delimiting and no embedded
/// commas in the data.
#[tauri::command]
pub async fn import_members_csv(
    pool: State<'_, SqlitePool>,
    csv_string: String,
    performed_by: Option<i64>,
) -> Result<ImportResult, String> {
    let mut success_count: i64 = 0;
    let mut error_count: i64 = 0;
    let mut errors: Vec<String> = Vec::new();

    let mut lines = csv_string
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty() && !l.starts_with('#'));

    // First non-comment line is the header — we don't actually use it for column
    // mapping (column order is fixed) but we skip it.
    let _header = lines.next();

    for (idx, line) in lines.enumerate() {
        let line_no = idx + 2; // header was line 1
        let cols: Vec<&str> = line.split(',').map(|c| c.trim()).collect();
        if cols.len() < 5 {
            error_count += 1;
            errors.push(format!("line {line_no}: needs at least 5 columns, got {}", cols.len()));
            continue;
        }

        let member_code = cols[0];
        let name = cols[1];
        let phone = if cols[2].is_empty() { None } else { Some(cols[2].to_string()) };
        let category = if cols[3].is_empty() { None } else { Some(cols[3].to_string()) };
        let join_date = cols[4];

        if member_code.is_empty() || name.is_empty() || join_date.is_empty() {
            error_count += 1;
            errors.push(format!(
                "line {line_no}: member_code, name, and join_date are required"
            ));
            continue;
        }

        let savings_term: i64 = cols
            .get(5)
            .and_then(|s| (!s.is_empty()).then(|| s.parse().ok()).flatten())
            .unwrap_or(24);
        let fixed_amount: f64 = cols
            .get(6)
            .and_then(|s| (!s.is_empty()).then(|| s.parse().ok()).flatten())
            .unwrap_or(0.0);

        let res: Result<(i64, String), sqlx::Error> = sqlx::query_as(
            "INSERT INTO members
                (member_code, name, phone, category, join_date,
                 savings_term_months, fixed_monthly_amount)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             RETURNING id, created_at",
        )
        .bind(member_code)
        .bind(name)
        .bind(&phone)
        .bind(&category)
        .bind(join_date)
        .bind(savings_term)
        .bind(fixed_amount)
        .fetch_one(&*pool)
        .await;

        match res {
            Ok((new_id, _)) => {
                success_count += 1;
                let snapshot = serde_json::json!({
                    "member_code": member_code,
                    "name":        name,
                    "join_date":   join_date,
                })
                .to_string();
                // Best-effort audit: ignore failures so a noisy audit doesn't
                // mask a successful import.
                let _ = sqlx::query(
                    "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
                     VALUES ('members', ?, 'INSERT', ?, ?)",
                )
                .bind(new_id)
                .bind(snapshot)
                .bind(performed_by)
                .execute(&*pool)
                .await;
            }
            Err(e) => {
                error_count += 1;
                errors.push(format!("line {line_no} ({member_code}): {e}"));
            }
        }
    }

    Ok(ImportResult {
        success_count,
        error_count,
        errors,
    })
}

/// Internal helper — write one audit_log row. Serialises the Member to JSON
/// for the snapshot columns.
async fn write_audit(
    pool: &SqlitePool,
    record_id: i64,
    action: &str,
    old: Option<&Member>,
    new: Option<&Member>,
    performed_by: Option<i64>,
) -> Result<(), String> {
    let old_json = old.map(|m| serde_json::to_string(m).unwrap_or_default());
    let new_json = new.map(|m| serde_json::to_string(m).unwrap_or_default());
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, old_values, new_values, performed_by)
         VALUES ('members', ?, ?, ?, ?, ?)",
    )
    .bind(record_id)
    .bind(action)
    .bind(&old_json)
    .bind(&new_json)
    .bind(performed_by)
    .execute(pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;
    Ok(())
}
