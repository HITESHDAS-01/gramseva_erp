use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Customer {
    pub id: i64,
    pub cust_code: String,
    pub name: String,
    pub phone: Option<String>,
    pub phone2: Option<String>,
    pub address: Option<String>,
    pub id_type: Option<String>,
    pub id_number: Option<String>,
    pub photo_path: Option<String>,
    pub id_doc_path: Option<String>,
    pub occupation: Option<String>,
    pub area: Option<String>,
    pub notes: Option<String>,
    pub is_active: i64,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateCustomerInput {
    pub name: String,
    pub phone: Option<String>,
    pub phone2: Option<String>,
    pub address: Option<String>,
    pub id_type: Option<String>,
    pub id_number: Option<String>,
    pub photo_path: Option<String>,
    pub id_doc_path: Option<String>,
    pub occupation: Option<String>,
    pub area: Option<String>,
    pub notes: Option<String>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateCustomerInput {
    pub name: Option<String>,
    pub phone: Option<String>,
    pub phone2: Option<String>,
    pub address: Option<String>,
    pub id_type: Option<String>,
    pub id_number: Option<String>,
    pub photo_path: Option<String>,
    pub id_doc_path: Option<String>,
    pub occupation: Option<String>,
    pub area: Option<String>,
    pub notes: Option<String>,
    pub is_active: Option<i64>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Serialize, FromRow, Clone)]
pub struct CustomerLoanSummary {
    pub id: i64,
    pub loan_no: String,
    pub principal: f64,
    pub interest_rate: f64,
    pub disburse_date: String,
    pub status: String,
}

#[derive(Debug, Serialize, FromRow, Clone)]
pub struct CustomerRepaymentRow {
    pub id: i64,
    pub loan_id: i64,
    pub receipt_no: String,
    pub repay_date: String,
    pub amount_paid: f64,
    pub principal_paid: f64,
    pub interest_paid: f64,
}

#[derive(Debug, Serialize)]
pub struct CustomerStatement {
    pub customer: Customer,
    pub loans: Vec<CustomerLoanSummary>,
    pub repayments: Vec<CustomerRepaymentRow>,
    pub total_principal: f64,
    pub total_paid: f64,
}

const CUST_COLS: &str =
    "id, cust_code, name, phone, phone2, address, id_type, id_number, photo_path, \
     id_doc_path, occupation, area, notes, is_active, created_at";

#[tauri::command]
pub async fn get_customers(
    pool: State<'_, SqlitePool>,
    search: Option<String>,
    area: Option<String>,
    route_id: Option<i64>,
) -> Result<Vec<Customer>, String> {
    let mut sql = format!("SELECT {CUST_COLS} FROM customers WHERE 1=1");
    if search.is_some() {
        sql.push_str(" AND (name LIKE ? OR phone LIKE ? OR cust_code LIKE ?)");
    }
    if area.is_some() {
        sql.push_str(" AND area = ?");
    }
    if route_id.is_some() {
        sql.push_str(
            " AND id IN (SELECT customer_id FROM customer_routes WHERE route_id = ?)",
        );
    }
    sql.push_str(" ORDER BY name ASC");

    let mut q = sqlx::query_as::<_, Customer>(&sql);
    if let Some(s) = &search {
        let pat = format!("%{s}%");
        q = q.bind(pat.clone()).bind(pat.clone()).bind(pat);
    }
    if let Some(a) = &area {
        q = q.bind(a.clone());
    }
    if let Some(r) = route_id {
        q = q.bind(r);
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn get_customer(pool: State<'_, SqlitePool>, id: i64) -> Result<Customer, String> {
    let sql = format!("SELECT {CUST_COLS} FROM customers WHERE id = ?");
    sqlx::query_as::<_, Customer>(&sql)
        .bind(id)
        .fetch_optional(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?
        .ok_or_else(|| "customer not found".to_string())
}

#[tauri::command]
pub async fn create_customer(
    pool: State<'_, SqlitePool>,
    data: CreateCustomerInput,
) -> Result<Customer, String> {
    // Generate cust_code from settings.cust_code_prefix + next sequence number.
    let prefix_row: Option<(String,)> =
        sqlx::query_as("SELECT value FROM settings WHERE key = 'cust_code_prefix'")
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let prefix = prefix_row.map(|(v,)| v).unwrap_or_else(|| "CUST".to_string());

    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM customers")
        .fetch_one(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;
    let cust_code = format!("{prefix}-{:04}", count + 1);

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO customers
            (cust_code, name, phone, phone2, address, id_type, id_number,
             photo_path, id_doc_path, occupation, area, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&cust_code)
    .bind(&data.name)
    .bind(&data.phone)
    .bind(&data.phone2)
    .bind(&data.address)
    .bind(&data.id_type)
    .bind(&data.id_number)
    .bind(&data.photo_path)
    .bind(&data.id_doc_path)
    .bind(&data.occupation)
    .bind(&data.area)
    .bind(&data.notes)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let customer = Customer {
        id: row.0,
        cust_code,
        name: data.name,
        phone: data.phone,
        phone2: data.phone2,
        address: data.address,
        id_type: data.id_type,
        id_number: data.id_number,
        photo_path: data.photo_path,
        id_doc_path: data.id_doc_path,
        occupation: data.occupation,
        area: data.area,
        notes: data.notes,
        is_active: 1,
        created_at: row.1,
    };

    let snapshot = serde_json::to_string(&customer).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('customers', ?, 'INSERT', ?, ?)",
    )
    .bind(customer.id)
    .bind(&snapshot)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(customer)
}

#[tauri::command]
pub async fn update_customer(
    pool: State<'_, SqlitePool>,
    id: i64,
    data: UpdateCustomerInput,
) -> Result<Customer, String> {
    let before = get_customer(pool.clone(), id).await?;

    sqlx::query(
        "UPDATE customers SET
            name        = COALESCE(?, name),
            phone       = COALESCE(?, phone),
            phone2      = COALESCE(?, phone2),
            address     = COALESCE(?, address),
            id_type     = COALESCE(?, id_type),
            id_number   = COALESCE(?, id_number),
            photo_path  = COALESCE(?, photo_path),
            id_doc_path = COALESCE(?, id_doc_path),
            occupation  = COALESCE(?, occupation),
            area        = COALESCE(?, area),
            notes       = COALESCE(?, notes),
            is_active   = COALESCE(?, is_active)
         WHERE id = ?",
    )
    .bind(&data.name)
    .bind(&data.phone)
    .bind(&data.phone2)
    .bind(&data.address)
    .bind(&data.id_type)
    .bind(&data.id_number)
    .bind(&data.photo_path)
    .bind(&data.id_doc_path)
    .bind(&data.occupation)
    .bind(&data.area)
    .bind(&data.notes)
    .bind(data.is_active)
    .bind(id)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let after = get_customer(pool.clone(), id).await?;

    let old_json = serde_json::to_string(&before).unwrap_or_default();
    let new_json = serde_json::to_string(&after).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, old_values, new_values, performed_by)
         VALUES ('customers', ?, 'UPDATE', ?, ?, ?)",
    )
    .bind(id)
    .bind(&old_json)
    .bind(&new_json)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(after)
}

#[tauri::command]
pub async fn get_customer_statement(
    pool: State<'_, SqlitePool>,
    id: i64,
) -> Result<CustomerStatement, String> {
    let customer = get_customer(pool.clone(), id).await?;

    let loans: Vec<CustomerLoanSummary> = sqlx::query_as::<_, CustomerLoanSummary>(
        "SELECT id, loan_no, principal, interest_rate, disburse_date, status
         FROM customer_loans
         WHERE customer_id = ?
         ORDER BY created_at DESC",
    )
    .bind(id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let repayments: Vec<CustomerRepaymentRow> = sqlx::query_as::<_, CustomerRepaymentRow>(
        "SELECT cr.id, cr.loan_id, cr.receipt_no, cr.repay_date,
                cr.amount_paid, cr.principal_paid, cr.interest_paid
         FROM customer_repayments cr
         JOIN customer_loans cl ON cl.id = cr.loan_id
         WHERE cl.customer_id = ?
         ORDER BY cr.repay_date DESC, cr.id DESC",
    )
    .bind(id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let total_principal: f64 = loans.iter().map(|l| l.principal).sum();
    let total_paid: f64 = repayments.iter().map(|r| r.amount_paid).sum();

    Ok(CustomerStatement {
        customer,
        loans,
        repayments,
        total_principal,
        total_paid,
    })
}
