use chrono::{Duration, Months, NaiveDate, Utc, Datelike};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Product {
    pub id: i64,
    pub product_code: String,
    pub name: String,
    pub brand: Option<String>,
    pub category: Option<String>,
    pub mrp: Option<f64>,
    pub cost_price: Option<f64>,
    pub is_active: i64,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateProductInput {
    pub product_code: Option<String>,        // auto if missing
    pub name: String,
    pub brand: Option<String>,
    pub category: Option<String>,
    pub mrp: Option<f64>,
    pub cost_price: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProductInput {
    pub name: Option<String>,
    pub brand: Option<String>,
    pub category: Option<String>,
    pub mrp: Option<f64>,
    pub cost_price: Option<f64>,
    pub is_active: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct FinancerLoan {
    pub id: i64,
    pub customer_id: i64,
    pub loan_no: String,
    pub product_id: Option<i64>,
    pub product_name: String,
    pub product_brand: Option<String>,
    pub serial_no: Option<String>,
    pub product_price: f64,
    pub down_payment: f64,
    pub financed_amount: f64,
    pub emi_amount: f64,
    pub total_emis: i64,
    pub collection_freq: String,
    pub disburse_date: String,
    pub status: String,
    pub repossession_date: Option<String>,
    pub repossession_notes: Option<String>,
    pub notes: Option<String>,
    pub created_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateFinancerLoanInput {
    pub customer_id: i64,
    pub product_id: Option<i64>,
    pub product_name: String,
    pub product_brand: Option<String>,
    pub serial_no: Option<String>,
    pub product_price: f64,
    pub down_payment: Option<f64>,
    pub emi_amount: f64,
    pub total_emis: i64,
    pub collection_freq: Option<String>,
    pub disburse_date: String,
    pub notes: Option<String>,
    pub account_id: Option<i64>,
    pub performed_by: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct FinancerRepayment {
    pub id: i64,
    pub loan_id: i64,
    pub schedule_id: Option<i64>,
    pub receipt_no: String,
    pub repay_date: String,
    pub amount_paid: f64,
    pub late_fee_paid: f64,
    pub collected_by: Option<i64>,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct FinancerRepaymentInput {
    pub loan_id: i64,
    pub repay_date: String,
    pub amount_paid: f64,
    pub late_fee_paid: Option<f64>,
    pub notes: Option<String>,
    pub recorded_by: Option<i64>,
}

const PRODUCT_COLS: &str =
    "id, product_code, name, brand, category, mrp, cost_price, is_active, created_at";

const FLOAN_COLS: &str =
    "id, customer_id, loan_no, product_id, product_name, product_brand, serial_no, \
     product_price, down_payment, financed_amount, emi_amount, total_emis, \
     collection_freq, disburse_date, status, repossession_date, repossession_notes, \
     notes, created_by, created_at";

// ── Products ─────────────────────────────────────────────────────

#[tauri::command]
pub async fn get_products(
    pool: State<'_, SqlitePool>,
    search: Option<String>,
    category: Option<String>,
) -> Result<Vec<Product>, String> {
    let mut sql = format!("SELECT {PRODUCT_COLS} FROM products WHERE is_active = 1");
    if search.is_some() {
        sql.push_str(" AND (name LIKE ? OR brand LIKE ? OR product_code LIKE ?)");
    }
    if category.is_some() {
        sql.push_str(" AND category = ?");
    }
    sql.push_str(" ORDER BY name ASC");

    let mut q = sqlx::query_as::<_, Product>(&sql);
    if let Some(s) = &search {
        let pat = format!("%{s}%");
        q = q.bind(pat.clone()).bind(pat.clone()).bind(pat);
    }
    if let Some(c) = &category {
        q = q.bind(c.clone());
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn create_product(
    pool: State<'_, SqlitePool>,
    data: CreateProductInput,
) -> Result<Product, String> {
    let code = match data.product_code {
        Some(c) if !c.trim().is_empty() => c.trim().to_string(),
        _ => {
            let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM products")
                .fetch_one(&*pool)
                .await
                .map_err(|e| format!("db error: {e}"))?;
            format!("PRD-{:05}", count + 1)
        }
    };

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO products (product_code, name, brand, category, mrp, cost_price)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(&code)
    .bind(&data.name)
    .bind(&data.brand)
    .bind(&data.category)
    .bind(data.mrp)
    .bind(data.cost_price)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(Product {
        id: row.0,
        product_code: code,
        name: data.name,
        brand: data.brand,
        category: data.category,
        mrp: data.mrp,
        cost_price: data.cost_price,
        is_active: 1,
        created_at: row.1,
    })
}

#[tauri::command]
pub async fn update_product(
    pool: State<'_, SqlitePool>,
    id: i64,
    data: UpdateProductInput,
) -> Result<Product, String> {
    sqlx::query(
        "UPDATE products SET
            name       = COALESCE(?, name),
            brand      = COALESCE(?, brand),
            category   = COALESCE(?, category),
            mrp        = COALESCE(?, mrp),
            cost_price = COALESCE(?, cost_price),
            is_active  = COALESCE(?, is_active)
         WHERE id = ?",
    )
    .bind(&data.name)
    .bind(&data.brand)
    .bind(&data.category)
    .bind(data.mrp)
    .bind(data.cost_price)
    .bind(data.is_active)
    .bind(id)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    sqlx::query_as::<_, Product>(&format!("SELECT {PRODUCT_COLS} FROM products WHERE id = ?"))
        .bind(id)
        .fetch_one(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

// ── Financer loans ───────────────────────────────────────────────

#[tauri::command]
pub async fn get_financer_loans(
    pool: State<'_, SqlitePool>,
    status: Option<String>,
    customer_id: Option<i64>,
) -> Result<Vec<FinancerLoan>, String> {
    let mut sql = format!("SELECT {FLOAN_COLS} FROM financer_loans WHERE 1=1");
    if status.is_some() {
        sql.push_str(" AND status = ?");
    }
    if customer_id.is_some() {
        sql.push_str(" AND customer_id = ?");
    }
    sql.push_str(" ORDER BY created_at DESC");

    let mut q = sqlx::query_as::<_, FinancerLoan>(&sql);
    if let Some(s) = &status {
        q = q.bind(s.clone());
    }
    if let Some(cid) = customer_id {
        q = q.bind(cid);
    }
    q.fetch_all(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn create_financer_loan(
    pool: State<'_, SqlitePool>,
    data: CreateFinancerLoanInput,
) -> Result<FinancerLoan, String> {
    let collection_freq = data.collection_freq.clone().unwrap_or_else(|| "monthly".into());
    let down_payment = data.down_payment.unwrap_or(0.0);
    let financed_amount = data.product_price - down_payment;
    let account_id = data.account_id.unwrap_or(1);

    if financed_amount <= 0.0 {
        return Err("financed_amount must be positive (down_payment >= product_price)".into());
    }
    if data.total_emis <= 0 {
        return Err("total_emis must be positive".into());
    }

    let disburse = NaiveDate::parse_from_str(&data.disburse_date, "%Y-%m-%d")
        .map_err(|_| format!("disburse_date must be YYYY-MM-DD"))?;

    // loan_no: FN-YYYY-XXXX (separate sequence from customer loans).
    let year = Utc::now().year();
    let year_pat = format!("FN-{year}-");
    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM financer_loans WHERE loan_no LIKE ?")
            .bind(format!("{year_pat}%"))
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let loan_no = format!("{year_pat}{:04}", count + 1);

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO financer_loans
            (customer_id, loan_no, product_id, product_name, product_brand, serial_no,
             product_price, down_payment, financed_amount, emi_amount, total_emis,
             collection_freq, disburse_date, status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.customer_id)
    .bind(&loan_no)
    .bind(data.product_id)
    .bind(&data.product_name)
    .bind(&data.product_brand)
    .bind(&data.serial_no)
    .bind(data.product_price)
    .bind(down_payment)
    .bind(financed_amount)
    .bind(data.emi_amount)
    .bind(data.total_emis)
    .bind(&collection_freq)
    .bind(&data.disburse_date)
    .bind(&data.notes)
    .bind(data.performed_by)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("loan insert error: {e}"))?;
    let loan_id = row.0;

    // Schedule rows — fixed EMI per period.
    for i in 1..=data.total_emis {
        let due = step_freq(disburse, &collection_freq, i)?;
        sqlx::query(
            "INSERT INTO financer_loan_schedule
                (loan_id, emi_no, due_date, emi_amount)
             VALUES (?, ?, ?, ?)",
        )
        .bind(loan_id)
        .bind(i)
        .bind(due.format("%Y-%m-%d").to_string())
        .bind(data.emi_amount)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("schedule insert error at EMI #{i}: {e}"))?;
    }

    // Cashbook: money OUT for financed_amount (price - down_payment).
    // Down payment is presumed to have been collected separately.
    let narration = format!(
        "Financer loan disbursement — {loan_no} ({})",
        data.product_name
    );
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, ?, 'expense', ?, 'financer_loan_disbursement', ?, 'financer_loan', ?, ?)",
    )
    .bind(&data.disburse_date)
    .bind(account_id)
    .bind(financed_amount)
    .bind(loan_id)
    .bind(&narration)
    .bind(data.performed_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    // If a down payment was collected, record it as income too.
    if down_payment > 0.0 {
        let dp_narration = format!("Down payment — {loan_no}");
        sqlx::query(
            "INSERT INTO cashbook
                (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
             VALUES (?, ?, 'income', ?, 'down_payment', ?, 'financer_loan', ?, ?)",
        )
        .bind(&data.disburse_date)
        .bind(account_id)
        .bind(down_payment)
        .bind(loan_id)
        .bind(&dp_narration)
        .bind(data.performed_by)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("cashbook down-payment insert error: {e}"))?;
    }

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;

    let loan = sqlx::query_as::<_, FinancerLoan>(&format!(
        "SELECT {FLOAN_COLS} FROM financer_loans WHERE id = ?"
    ))
    .bind(loan_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let snapshot = serde_json::to_string(&loan).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('financer_loans', ?, 'INSERT', ?, ?)",
    )
    .bind(loan.id)
    .bind(&snapshot)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(loan)
}

#[tauri::command]
pub async fn record_financer_repayment(
    pool: State<'_, SqlitePool>,
    data: FinancerRepaymentInput,
) -> Result<FinancerRepayment, String> {
    let date_compact = data.repay_date.replace('-', "");
    if date_compact.len() != 8 {
        return Err(format!("repay_date must be YYYY-MM-DD"));
    }
    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM financer_repayments WHERE repay_date = ?")
            .bind(&data.repay_date)
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let receipt_no = format!("FRP-{}-{:04}", date_compact, count + 1);

    let loan: FinancerLoan = sqlx::query_as::<_, FinancerLoan>(&format!(
        "SELECT {FLOAN_COLS} FROM financer_loans WHERE id = ?"
    ))
    .bind(data.loan_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("loan not found: {e}"))?;

    if loan.status == "closed" || loan.status == "repossessed" {
        return Err(format!("loan {} is {} — cannot record repayment", loan.loan_no, loan.status));
    }

    let late_fee_paid = data.late_fee_paid.unwrap_or(0.0);

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    // Settle the earliest unpaid schedule row whose emi_amount fits in amount_paid.
    let unpaid: Option<(i64, f64)> = sqlx::query_as(
        "SELECT id, emi_amount FROM financer_loan_schedule
         WHERE loan_id = ? AND is_paid = 0
         ORDER BY emi_no ASC LIMIT 1",
    )
    .bind(data.loan_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| format!("schedule lookup error: {e}"))?;

    let schedule_id: Option<i64> = match unpaid {
        Some((sid, emi)) if data.amount_paid + 0.005 >= emi => {
            sqlx::query(
                "UPDATE financer_loan_schedule
                 SET is_paid = 1, paid_date = ?, paid_amount = ?, late_fee = ?
                 WHERE id = ?",
            )
            .bind(&data.repay_date)
            .bind(data.amount_paid)
            .bind(late_fee_paid)
            .bind(sid)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("schedule update error: {e}"))?;
            Some(sid)
        }
        _ => None,
    };

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO financer_repayments
            (loan_id, schedule_id, receipt_no, repay_date, amount_paid, late_fee_paid,
             collected_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.loan_id)
    .bind(schedule_id)
    .bind(&receipt_no)
    .bind(&data.repay_date)
    .bind(data.amount_paid)
    .bind(late_fee_paid)
    .bind(data.recorded_by)
    .bind(&data.notes)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("repayment insert error: {e}"))?;

    let repayment = FinancerRepayment {
        id: row.0,
        loan_id: data.loan_id,
        schedule_id,
        receipt_no: receipt_no.clone(),
        repay_date: data.repay_date.clone(),
        amount_paid: data.amount_paid,
        late_fee_paid,
        collected_by: data.recorded_by,
        notes: data.notes.clone(),
        created_at: row.1,
    };

    // Cashbook in.
    let narration = format!("Financer EMI — receipt {receipt_no} ({})", loan.loan_no);
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, 1, 'income', ?, 'financer_repayment', ?, 'financer_repayment', ?, ?)",
    )
    .bind(&data.repay_date)
    .bind(data.amount_paid + late_fee_paid)
    .bind(repayment.id)
    .bind(&narration)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    // Close the loan when all schedule rows are paid.
    let (remaining,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM financer_loan_schedule WHERE loan_id = ? AND is_paid = 0",
    )
    .bind(data.loan_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("db error: {e}"))?;
    if remaining == 0 {
        sqlx::query("UPDATE financer_loans SET status = 'closed' WHERE id = ?")
            .bind(data.loan_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("close loan error: {e}"))?;
    }

    let snapshot = serde_json::to_string(&repayment).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('financer_repayments', ?, 'INSERT', ?, ?)",
    )
    .bind(repayment.id)
    .bind(&snapshot)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("audit insert error: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;
    Ok(repayment)
}

#[tauri::command]
pub async fn mark_repossessed(
    pool: State<'_, SqlitePool>,
    loan_id: i64,
    date: String,
    notes: Option<String>,
    performed_by: Option<i64>,
) -> Result<FinancerLoan, String> {
    sqlx::query(
        "UPDATE financer_loans
         SET status = 'repossessed', repossession_date = ?, repossession_notes = ?
         WHERE id = ?",
    )
    .bind(&date)
    .bind(&notes)
    .bind(loan_id)
    .execute(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let loan = sqlx::query_as::<_, FinancerLoan>(&format!(
        "SELECT {FLOAN_COLS} FROM financer_loans WHERE id = ?"
    ))
    .bind(loan_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let snapshot = serde_json::to_string(&loan).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('financer_loans', ?, 'UPDATE', ?, ?)",
    )
    .bind(loan_id)
    .bind(&snapshot)
    .bind(performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(loan)
}

fn step_freq(start: NaiveDate, freq: &str, steps: i64) -> Result<NaiveDate, String> {
    match freq {
        "daily" => start
            .checked_add_signed(Duration::days(steps))
            .ok_or_else(|| "date overflow".into()),
        "weekly" => start
            .checked_add_signed(Duration::weeks(steps))
            .ok_or_else(|| "date overflow".into()),
        "monthly" => start
            .checked_add_months(Months::new(steps as u32))
            .ok_or_else(|| "date overflow".into()),
        other => Err(format!("unknown collection_freq '{other}'")),
    }
}
