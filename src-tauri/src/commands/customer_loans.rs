use chrono::{Datelike, Duration, Months, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct CustomerLoan {
    pub id: i64,
    pub customer_id: i64,
    pub loan_no: String,
    pub principal: f64,
    pub interest_rate: f64,
    pub interest_type: String,
    pub collection_freq: String,
    pub tenure_value: i64,
    pub tenure_unit: String,
    pub disburse_date: String,
    pub first_emi_date: String,
    pub status: String,
    pub collateral_type: Option<String>,
    pub collateral_desc: Option<String>,
    pub collateral_value: Option<f64>,
    pub guarantor1_name: Option<String>,
    pub guarantor1_phone: Option<String>,
    pub guarantor2_name: Option<String>,
    pub guarantor2_phone: Option<String>,
    pub processing_fee: f64,
    pub disbursed_amount: f64,
    pub notes: Option<String>,
    pub created_by: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct CustomerScheduleRow {
    pub id: i64,
    pub loan_id: i64,
    pub installment_no: i64,
    pub due_date: String,
    pub principal: f64,
    pub interest: f64,
    pub total_due: f64,
    pub is_paid: i64,
    pub paid_date: Option<String>,
    pub paid_amount: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct CustomerRepayment {
    pub id: i64,
    pub loan_id: i64,
    pub schedule_id: Option<i64>,
    pub receipt_no: String,
    pub repay_date: String,
    pub amount_paid: f64,
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub penal_interest: f64,
    pub collection_method: Option<String>,
    pub collected_by: Option<i64>,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateCustomerLoanInput {
    pub customer_id: i64,
    pub principal: f64,
    pub interest_rate: f64,
    pub interest_type: Option<String>,    // default 'flat'
    pub collection_freq: Option<String>,  // 'daily' | 'weekly' | 'monthly' | 'lumpsum'
    pub tenure_value: i64,
    pub tenure_unit: Option<String>,      // 'days' | 'weeks' | 'months'
    pub disburse_date: String,            // YYYY-MM-DD
    pub first_emi_date: Option<String>,   // defaults to disburse_date + 1 unit
    pub collateral_type: Option<String>,
    pub collateral_desc: Option<String>,
    pub collateral_value: Option<f64>,
    pub guarantor1_name: Option<String>,
    pub guarantor1_phone: Option<String>,
    pub guarantor2_name: Option<String>,
    pub guarantor2_phone: Option<String>,
    pub processing_fee: Option<f64>,
    pub notes: Option<String>,
    pub account_id: Option<i64>,          // disbursing account
    pub performed_by: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct CustomerRepaymentInput {
    pub loan_id: i64,
    pub repay_date: String,
    pub amount_paid: f64,
    pub principal_paid: f64,
    pub interest_paid: f64,
    pub penal_interest: Option<f64>,
    pub collection_method: Option<String>,
    pub notes: Option<String>,
    pub recorded_by: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OverdueLoan {
    pub loan_id: i64,
    pub loan_no: String,
    pub customer_id: i64,
    pub customer_name: String,
    pub phone: Option<String>,
    pub principal: f64,
    pub earliest_overdue: String,
    pub days_overdue: i64,
    pub installments_overdue: i64,
    pub amount_overdue: f64,
}

#[derive(Debug, Serialize)]
pub struct OutstandingCalc {
    pub loan_id: i64,
    pub as_of_date: String,
    pub principal_outstanding: f64,
    pub interest_outstanding: f64,
    pub penal_interest: f64,
    pub total_outstanding: f64,
    pub days_overdue: i64,
}

const LOAN_COLS: &str =
    "id, customer_id, loan_no, principal, interest_rate, interest_type, collection_freq, \
     tenure_value, tenure_unit, disburse_date, first_emi_date, status, \
     collateral_type, collateral_desc, collateral_value, \
     guarantor1_name, guarantor1_phone, guarantor2_name, guarantor2_phone, \
     processing_fee, disbursed_amount, notes, created_by, created_at";

#[tauri::command]
pub async fn get_customer_loans(
    pool: State<'_, SqlitePool>,
    status: Option<String>,
    customer_id: Option<i64>,
) -> Result<Vec<CustomerLoan>, String> {
    let mut sql = format!("SELECT {LOAN_COLS} FROM customer_loans WHERE 1=1");
    if status.is_some() {
        sql.push_str(" AND status = ?");
    }
    if customer_id.is_some() {
        sql.push_str(" AND customer_id = ?");
    }
    sql.push_str(" ORDER BY created_at DESC");

    let mut q = sqlx::query_as::<_, CustomerLoan>(&sql);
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
pub async fn get_customer_loan_schedule(
    pool: State<'_, SqlitePool>,
    loan_id: i64,
) -> Result<Vec<CustomerScheduleRow>, String> {
    sqlx::query_as::<_, CustomerScheduleRow>(
        "SELECT id, loan_id, installment_no, due_date, principal, interest, total_due,
                is_paid, paid_date, paid_amount
         FROM customer_loan_schedule
         WHERE loan_id = ?
         ORDER BY installment_no ASC",
    )
    .bind(loan_id)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

/// Create + disburse in one go. Generates a flat-rate schedule, writes the cashbook
/// disbursement entry, all in a single transaction.
#[tauri::command]
pub async fn create_customer_loan(
    pool: State<'_, SqlitePool>,
    data: CreateCustomerLoanInput,
) -> Result<CustomerLoan, String> {
    let interest_type = data.interest_type.clone().unwrap_or_else(|| "flat".into());
    let collection_freq = data.collection_freq.clone().unwrap_or_else(|| "monthly".into());
    let tenure_unit = data.tenure_unit.clone().unwrap_or_else(|| "months".into());
    let processing_fee = data.processing_fee.unwrap_or(0.0);
    let disbursed_amount = data.principal - processing_fee;
    let account_id = data.account_id.unwrap_or(1);

    let disburse = NaiveDate::parse_from_str(&data.disburse_date, "%Y-%m-%d")
        .map_err(|_| format!("disburse_date must be YYYY-MM-DD, got '{}'", data.disburse_date))?;

    // first_emi_date: default to disburse_date + 1 unit
    let first_emi_date = match data.first_emi_date.as_deref() {
        Some(s) => s.to_string(),
        None => add_unit(disburse, &tenure_unit, 1)?
            .format("%Y-%m-%d")
            .to_string(),
    };
    let first_emi = NaiveDate::parse_from_str(&first_emi_date, "%Y-%m-%d")
        .map_err(|_| format!("first_emi_date must be YYYY-MM-DD"))?;

    // loan_no — LN-YYYY-XXXX scoped to year.
    let year = Utc::now().year();
    let prefix_row: Option<(String,)> =
        sqlx::query_as("SELECT value FROM settings WHERE key = 'loan_no_prefix'")
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let prefix = prefix_row.map(|(v,)| v).unwrap_or_else(|| "LN".to_string());
    let year_pat = format!("{prefix}-{year}-");
    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM customer_loans WHERE loan_no LIKE ?")
            .bind(format!("{year_pat}%"))
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let loan_no = format!("{year_pat}{:04}", count + 1);

    // Compute flat-rate schedule.
    let (schedule, _per_emi) = build_flat_schedule(
        data.principal,
        data.interest_rate,
        data.tenure_value,
        &tenure_unit,
        first_emi,
    )?;

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO customer_loans
            (customer_id, loan_no, principal, interest_rate, interest_type, collection_freq,
             tenure_value, tenure_unit, disburse_date, first_emi_date, status,
             collateral_type, collateral_desc, collateral_value,
             guarantor1_name, guarantor1_phone, guarantor2_name, guarantor2_phone,
             processing_fee, disbursed_amount, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active',
                 ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.customer_id)
    .bind(&loan_no)
    .bind(data.principal)
    .bind(data.interest_rate)
    .bind(&interest_type)
    .bind(&collection_freq)
    .bind(data.tenure_value)
    .bind(&tenure_unit)
    .bind(&data.disburse_date)
    .bind(&first_emi_date)
    .bind(&data.collateral_type)
    .bind(&data.collateral_desc)
    .bind(data.collateral_value)
    .bind(&data.guarantor1_name)
    .bind(&data.guarantor1_phone)
    .bind(&data.guarantor2_name)
    .bind(&data.guarantor2_phone)
    .bind(processing_fee)
    .bind(disbursed_amount)
    .bind(&data.notes)
    .bind(data.performed_by)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("loan insert error: {e}"))?;
    let loan_id = row.0;

    // Insert schedule rows.
    for s in &schedule {
        sqlx::query(
            "INSERT INTO customer_loan_schedule
                (loan_id, installment_no, due_date, principal, interest, total_due)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(loan_id)
        .bind(s.installment_no)
        .bind(&s.due_date)
        .bind(s.principal)
        .bind(s.interest)
        .bind(s.total_due)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("schedule insert error at #{}: {e}", s.installment_no))?;
    }

    // Cashbook: money out from the disbursing account = disbursed_amount.
    let narration = format!("Customer loan disbursement — {loan_no}");
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, ?, 'expense', ?, 'customer_loan_disbursement', ?, 'customer_loan', ?, ?)",
    )
    .bind(&data.disburse_date)
    .bind(account_id)
    .bind(disbursed_amount)
    .bind(loan_id)
    .bind(&narration)
    .bind(data.performed_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    tx.commit()
        .await
        .map_err(|e| format!("commit error: {e}"))?;

    // Audit log + return the row.
    let loan = sqlx::query_as::<_, CustomerLoan>(&format!(
        "SELECT {LOAN_COLS} FROM customer_loans WHERE id = ?"
    ))
    .bind(loan_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let snapshot = serde_json::to_string(&loan).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('customer_loans', ?, 'INSERT', ?, ?)",
    )
    .bind(loan.id)
    .bind(&snapshot)
    .bind(data.performed_by)
    .execute(&*pool)
    .await
    .map_err(|e| format!("audit error: {e}"))?;

    Ok(loan)
}

/// Record a repayment. Settles oldest unpaid schedule rows up to principal_paid,
/// writes cashbook income, closes the loan when fully repaid, audits.
#[tauri::command]
pub async fn record_customer_repayment(
    pool: State<'_, SqlitePool>,
    data: CustomerRepaymentInput,
) -> Result<CustomerRepayment, String> {
    // Receipt: REP-YYYYMMDD-XXXX
    let date_compact = data.repay_date.replace('-', "");
    if date_compact.len() != 8 {
        return Err(format!("repay_date must be YYYY-MM-DD, got '{}'", data.repay_date));
    }
    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM customer_repayments WHERE repay_date = ?")
            .bind(&data.repay_date)
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let receipt_no = format!("REP-{}-{:04}", date_compact, count + 1);

    let loan: CustomerLoan = sqlx::query_as::<_, CustomerLoan>(&format!(
        "SELECT {LOAN_COLS} FROM customer_loans WHERE id = ?"
    ))
    .bind(data.loan_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("loan not found: {e}"))?;

    if loan.status == "closed" {
        return Err(format!("loan {} is already closed", loan.loan_no));
    }

    let penal_interest = data.penal_interest.unwrap_or(0.0);

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("tx begin error: {e}"))?;

    // Settle oldest unpaid schedule rows up to principal_paid. Mark each row
    // as fully paid when its principal portion is covered.
    let mut remaining_principal = data.principal_paid;
    let unpaid: Vec<(i64, f64)> = sqlx::query_as(
        "SELECT id, principal FROM customer_loan_schedule
         WHERE loan_id = ? AND is_paid = 0
         ORDER BY installment_no ASC",
    )
    .bind(data.loan_id)
    .fetch_all(&mut *tx)
    .await
    .map_err(|e| format!("schedule lookup error: {e}"))?;

    let mut last_settled_schedule: Option<i64> = None;
    for (schedule_id, principal) in unpaid {
        if remaining_principal + 0.005 < principal {
            break;
        }
        sqlx::query(
            "UPDATE customer_loan_schedule SET is_paid = 1, paid_date = ?, paid_amount = ?
             WHERE id = ?",
        )
        .bind(&data.repay_date)
        .bind(data.amount_paid)
        .bind(schedule_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("schedule update error: {e}"))?;
        remaining_principal -= principal;
        last_settled_schedule = Some(schedule_id);
    }

    let row: (i64, String) = sqlx::query_as(
        "INSERT INTO customer_repayments
            (loan_id, schedule_id, receipt_no, repay_date, amount_paid,
             principal_paid, interest_paid, penal_interest,
             collection_method, collected_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, created_at",
    )
    .bind(data.loan_id)
    .bind(last_settled_schedule)
    .bind(&receipt_no)
    .bind(&data.repay_date)
    .bind(data.amount_paid)
    .bind(data.principal_paid)
    .bind(data.interest_paid)
    .bind(penal_interest)
    .bind(&data.collection_method)
    .bind(data.recorded_by)
    .bind(&data.notes)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("repayment insert error: {e}"))?;

    let repayment = CustomerRepayment {
        id: row.0,
        loan_id: data.loan_id,
        schedule_id: last_settled_schedule,
        receipt_no: receipt_no.clone(),
        repay_date: data.repay_date.clone(),
        amount_paid: data.amount_paid,
        principal_paid: data.principal_paid,
        interest_paid: data.interest_paid,
        penal_interest,
        collection_method: data.collection_method.clone(),
        collected_by: data.recorded_by,
        notes: data.notes.clone(),
        created_at: row.1,
    };

    // Cashbook (money in to Cash in Hand).
    let narration = format!("Customer repayment — receipt {receipt_no} ({})", loan.loan_no);
    sqlx::query(
        "INSERT INTO cashbook
            (entry_date, account_id, type, amount, category, ref_id, ref_type, narration, recorded_by)
         VALUES (?, 1, 'income', ?, 'customer_repayment', ?, 'customer_repayment', ?, ?)",
    )
    .bind(&data.repay_date)
    .bind(data.amount_paid)
    .bind(repayment.id)
    .bind(&narration)
    .bind(data.recorded_by)
    .execute(&mut *tx)
    .await
    .map_err(|e| format!("cashbook insert error: {e}"))?;

    // Close the loan if cumulative principal_paid covers the original principal.
    let (total_principal_paid,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(principal_paid), 0.0) FROM customer_repayments WHERE loan_id = ?",
    )
    .bind(data.loan_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| format!("repayment sum error: {e}"))?;

    if total_principal_paid + 0.005 >= loan.principal {
        sqlx::query("UPDATE customer_loans SET status = 'closed' WHERE id = ?")
            .bind(data.loan_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("close loan error: {e}"))?;
    }

    let snapshot = serde_json::to_string(&repayment).unwrap_or_default();
    sqlx::query(
        "INSERT INTO audit_log (table_name, record_id, action, new_values, performed_by)
         VALUES ('customer_repayments', ?, 'INSERT', ?, ?)",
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

/// Active loans with at least one schedule row overdue (due_date < today).
/// Returns the earliest overdue date + count of overdue installments per loan.
#[tauri::command]
pub async fn get_overdue_loans(
    pool: State<'_, SqlitePool>,
    days_overdue: Option<i64>,
) -> Result<Vec<OverdueLoan>, String> {
    let today = Utc::now().date_naive().format("%Y-%m-%d").to_string();
    let cutoff = match days_overdue {
        Some(d) => (Utc::now().date_naive() - Duration::days(d))
            .format("%Y-%m-%d")
            .to_string(),
        None => today.clone(),
    };

    sqlx::query_as::<_, OverdueLoan>(
        "SELECT cl.id              AS loan_id,
                cl.loan_no          AS loan_no,
                cl.customer_id      AS customer_id,
                c.name              AS customer_name,
                c.phone             AS phone,
                cl.principal        AS principal,
                MIN(s.due_date)     AS earliest_overdue,
                CAST(julianday(?) - julianday(MIN(s.due_date)) AS INTEGER) AS days_overdue,
                COUNT(s.id)         AS installments_overdue,
                COALESCE(SUM(s.total_due), 0.0) AS amount_overdue
         FROM customer_loans cl
         JOIN customers c ON c.id = cl.customer_id
         JOIN customer_loan_schedule s ON s.loan_id = cl.id
         WHERE cl.status = 'active'
           AND s.is_paid = 0
           AND s.due_date <= ?
         GROUP BY cl.id
         ORDER BY MIN(s.due_date) ASC",
    )
    .bind(&today)
    .bind(&cutoff)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))
}

#[tauri::command]
pub async fn calculate_outstanding(
    pool: State<'_, SqlitePool>,
    loan_id: i64,
    as_of_date: String,
) -> Result<OutstandingCalc, String> {
    let loan: CustomerLoan = sqlx::query_as::<_, CustomerLoan>(&format!(
        "SELECT {LOAN_COLS} FROM customer_loans WHERE id = ?"
    ))
    .bind(loan_id)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("loan not found: {e}"))?;

    let (principal_paid,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(principal_paid), 0.0) FROM customer_repayments
         WHERE loan_id = ? AND repay_date <= ?",
    )
    .bind(loan_id)
    .bind(&as_of_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (interest_unpaid,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(interest), 0.0) FROM customer_loan_schedule
         WHERE loan_id = ? AND is_paid = 0 AND due_date <= ?",
    )
    .bind(loan_id)
    .bind(&as_of_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    // Days overdue from the earliest unpaid schedule row.
    let earliest: Option<(String,)> = sqlx::query_as(
        "SELECT MIN(due_date) FROM customer_loan_schedule
         WHERE loan_id = ? AND is_paid = 0",
    )
    .bind(loan_id)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;
    let days_overdue: i64 = match earliest.and_then(|(d,)| Some(d)) {
        Some(d) => {
            let due = NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok();
            let as_of = NaiveDate::parse_from_str(&as_of_date, "%Y-%m-%d").ok();
            match (due, as_of) {
                (Some(d), Some(a)) => (a - d).num_days().max(0),
                _ => 0,
            }
        }
        None => 0,
    };

    let principal_outstanding = (loan.principal - principal_paid).max(0.0);

    // Penal interest: settings.penal_interest_rate is "% per month".
    let rate_row: Option<(String,)> =
        sqlx::query_as("SELECT value FROM settings WHERE key = 'penal_interest_rate'")
            .fetch_optional(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;
    let monthly_rate: f64 = rate_row.and_then(|(v,)| v.parse().ok()).unwrap_or(2.0);
    let months_overdue = days_overdue as f64 / 30.0;
    let penal_interest = principal_outstanding * (monthly_rate / 100.0) * months_overdue;

    let total_outstanding = principal_outstanding + interest_unpaid + penal_interest;

    Ok(OutstandingCalc {
        loan_id,
        as_of_date,
        principal_outstanding,
        interest_outstanding: interest_unpaid,
        penal_interest,
        total_outstanding,
        days_overdue,
    })
}

// ── Internals ────────────────────────────────────────────────────

struct ScheduleEntry {
    installment_no: i64,
    due_date: String,
    principal: f64,
    interest: f64,
    total_due: f64,
}

/// Flat-rate schedule: interest is computed on the full original principal
/// and distributed evenly across installments alongside an even principal
/// portion. Works for daily/weekly/monthly tenures (the only thing that
/// changes is the date stepping and what "1 year" means).
fn build_flat_schedule(
    principal: f64,
    annual_rate: f64,
    count: i64,
    unit: &str,
    first_emi: NaiveDate,
) -> Result<(Vec<ScheduleEntry>, f64), String> {
    if count <= 0 {
        return Err("tenure_value must be positive".into());
    }
    let years = match unit {
        "days" => count as f64 / 365.0,
        "weeks" => count as f64 / 52.0,
        "months" => count as f64 / 12.0,
        _ => return Err(format!("unknown tenure_unit '{unit}'")),
    };
    let total_interest = principal * (annual_rate / 100.0) * years;
    let per_principal = principal / count as f64;
    let per_interest = total_interest / count as f64;
    let per_total = per_principal + per_interest;

    let mut out = Vec::with_capacity(count as usize);
    for i in 0..count {
        // i = 0 → first_emi itself (1st installment due that date).
        let due = step_unit(first_emi, unit, i)?;
        out.push(ScheduleEntry {
            installment_no: i + 1,
            due_date: due.format("%Y-%m-%d").to_string(),
            principal: per_principal,
            interest: per_interest,
            total_due: per_total,
        });
    }
    Ok((out, per_total))
}

fn step_unit(start: NaiveDate, unit: &str, steps: i64) -> Result<NaiveDate, String> {
    match unit {
        "days" => start
            .checked_add_signed(Duration::days(steps))
            .ok_or_else(|| "date overflow".into()),
        "weeks" => start
            .checked_add_signed(Duration::weeks(steps))
            .ok_or_else(|| "date overflow".into()),
        "months" => start
            .checked_add_months(Months::new(steps as u32))
            .ok_or_else(|| "date overflow".into()),
        other => Err(format!("unknown tenure_unit '{other}'")),
    }
}

fn add_unit(start: NaiveDate, unit: &str, steps: i64) -> Result<NaiveDate, String> {
    step_unit(start, unit, steps)
}
