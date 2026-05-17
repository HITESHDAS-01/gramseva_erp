use chrono::{Local, Months, NaiveDate};
use serde::Serialize;
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use super::transactions::TickRow;

#[derive(Debug, Serialize)]
pub struct KPIDashboard {
    pub total_treasury: f64,
    pub active_loans_out: f64,
    pub total_interest_earned: f64,
    pub total_penalty_collected: f64,
    pub current_month_collection: f64,
    // COUNT-derived fields: surfaced as f64 (CAST AS REAL in SQL) so they
    // share the same number type as the SUM-derived fields. SQLite returns
    // INTEGER for COUNT by default and sqlx refuses to coerce INTEGER into
    // a Rust f64 binding — keeping these uniform avoids a class of runtime
    // type-mismatch errors.
    pub total_active_members: f64,
    pub pending_installments: f64,
    pub overdue_loans: f64,
    pub as_of: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct PLLine {
    pub label: String,
    pub amount: f64,
}

#[derive(Debug, Serialize)]
pub struct PLStatement {
    pub from_date: String,
    pub to_date: String,
    pub income: Vec<PLLine>,
    pub income_total: f64,
    pub expenses: Vec<PLLine>,
    pub expenses_total: f64,
    pub net_surplus: f64,
}

#[derive(Debug, Serialize)]
pub struct BalanceSheet {
    pub as_of_date: String,
    pub assets: Vec<PLLine>,
    pub assets_total: f64,
    pub liabilities: Vec<PLLine>,
    pub liabilities_total: f64,
    pub net_worth: f64,
}

#[derive(Debug, Serialize)]
pub struct CollectionReport {
    pub month: String,
    pub total_expected: f64,
    pub total_collected: f64,
    pub total_penalty: f64,
    pub members_paid: i64,
    pub members_pending: i64,
    pub rows: Vec<TickRow>,
}

#[derive(Debug, Serialize, FromRow, Clone)]
pub struct MaturityRow {
    pub member_id: i64,
    pub member_code: String,
    pub name: String,
    pub join_date: String,
    pub savings_term_months: i64,
    pub fixed_monthly_amount: f64,
    pub maturity_date: String,
    pub days_to_maturity: i64,
    pub total_saved: f64,
    pub expected_total: f64,
}

#[tauri::command]
pub async fn get_dashboard_kpis(pool: State<'_, SqlitePool>) -> Result<KPIDashboard, String> {
    let now = Local::now();
    let today = now.format("%Y-%m-%d").to_string();
    let current_month = now.format("%Y-%m").to_string();

    // Treasury = Σ(opening_bal across active accounts) + Σ(income) − Σ(expense).
    // All SUM/COUNT fallbacks use 0.0 (REAL) so sqlx doesn't reject the bind
    // when the table is empty and the COALESCE picks the literal default.
    let (opening_total,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(opening_bal), 0.0) FROM accounts WHERE is_active = 1",
    )
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (cash_income,): (f64,) =
        sqlx::query_as("SELECT COALESCE(SUM(amount), 0.0) FROM cashbook WHERE type = 'income'")
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let (cash_expense,): (f64,) =
        sqlx::query_as("SELECT COALESCE(SUM(amount), 0.0) FROM cashbook WHERE type = 'expense'")
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let total_treasury = opening_total + cash_income - cash_expense;

    // Outstanding principal on currently active loans.
    let (active_loans_out,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(l.amount - COALESCE(rp.paid, 0.0)), 0.0)
         FROM loans l
         LEFT JOIN (
            SELECT loan_id, SUM(principal_paid) AS paid
            FROM loan_repayments GROUP BY loan_id
         ) rp ON rp.loan_id = l.id
         WHERE l.status = 'active'",
    )
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (total_interest_earned,): (f64,) =
        sqlx::query_as("SELECT COALESCE(SUM(interest_paid), 0.0) FROM loan_repayments")
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let (total_penalty_collected,): (f64,) =
        sqlx::query_as("SELECT COALESCE(SUM(penalty), 0.0) FROM transactions")
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let (current_month_collection,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM transactions WHERE month_for = ?",
    )
    .bind(&current_month)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    // COUNT(*) is INTEGER in SQLite; cast to REAL so the bind matches the
    // f64 fields in KPIDashboard (uniform numeric type for the dashboard).
    let (total_active_members,): (f64,) =
        sqlx::query_as("SELECT CAST(COUNT(*) AS REAL) FROM members WHERE is_active = 1")
            .fetch_one(&*pool)
            .await
            .map_err(|e| format!("db error: {e}"))?;

    let (pending_installments,): (f64,) = sqlx::query_as(
        "SELECT CAST(COUNT(*) AS REAL) FROM members m
         WHERE m.is_active = 1
         AND NOT EXISTS (
             SELECT 1 FROM transactions t
             WHERE t.member_id = m.id AND t.month_for = ?
         )",
    )
    .bind(&current_month)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (overdue_loans,): (f64,) = sqlx::query_as(
        "SELECT CAST(COUNT(DISTINCT l.id) AS REAL) FROM loans l
         JOIN loan_schedule s ON s.loan_id = l.id
         WHERE l.status = 'active'
           AND s.is_paid = 0
           AND s.due_date < ?",
    )
    .bind(&today)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    Ok(KPIDashboard {
        total_treasury,
        active_loans_out,
        total_interest_earned,
        total_penalty_collected,
        current_month_collection,
        total_active_members,
        pending_installments,
        overdue_loans,
        as_of: today,
    })
}

/// P&L per blueprint §11. Period is inclusive on both ends (YYYY-MM-DD).
#[tauri::command]
pub async fn get_pl_statement(
    pool: State<'_, SqlitePool>,
    from_date: String,
    to_date: String,
) -> Result<PLStatement, String> {
    // ── Income ─────────────────────────────────────────────────────
    let (savings_collected,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM transactions
         WHERE txn_date >= ? AND txn_date <= ?",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (interest_earned,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(interest_paid), 0.0) FROM loan_repayments
         WHERE repay_date >= ? AND repay_date <= ?",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (penalty_collected,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(penalty), 0.0) FROM transactions
         WHERE txn_date >= ? AND txn_date <= ?",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (investment_returns,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM investment_returns
         WHERE return_date >= ? AND return_date <= ?",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (misc_income,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(amount), 0.0) FROM cashbook
         WHERE type = 'income' AND category = 'misc_income'
           AND entry_date >= ? AND entry_date <= ?",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let income = vec![
        PLLine { label: "Savings Collected".into(),  amount: savings_collected },
        PLLine { label: "Interest Earned".into(),    amount: interest_earned },
        PLLine { label: "Penalty Collected".into(),  amount: penalty_collected },
        PLLine { label: "Investment Returns".into(), amount: investment_returns },
        PLLine { label: "Misc Income".into(),        amount: misc_income },
    ];
    let income_total: f64 = income.iter().map(|l| l.amount).sum();

    // ── Expenses by category + external loan interest ──────────────
    let cat_rows: Vec<(String, f64)> = sqlx::query_as(
        "SELECT ec.name, COALESCE(SUM(e.amount), 0.0) AS total
         FROM expense_categories ec
         LEFT JOIN expenses e
                ON e.category_id = ec.id
               AND e.expense_date >= ?
               AND e.expense_date <= ?
         GROUP BY ec.id, ec.name
         HAVING total > 0
         ORDER BY total DESC",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let (external_interest,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(interest_paid), 0.0) FROM external_loan_repayments
         WHERE repay_date >= ? AND repay_date <= ?",
    )
    .bind(&from_date)
    .bind(&to_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let mut expenses: Vec<PLLine> = cat_rows
        .into_iter()
        .map(|(label, amount)| PLLine { label, amount })
        .collect();
    expenses.push(PLLine {
        label: "External Loan Interest".into(),
        amount: external_interest,
    });
    let expenses_total: f64 = expenses.iter().map(|l| l.amount).sum();

    let net_surplus = income_total - expenses_total;

    Ok(PLStatement {
        from_date,
        to_date,
        income,
        income_total,
        expenses,
        expenses_total,
        net_surplus,
    })
}

#[tauri::command]
pub async fn get_balance_sheet(
    pool: State<'_, SqlitePool>,
    as_of_date: String,
) -> Result<BalanceSheet, String> {
    // ── Per-account balances as of date ────────────────────────────
    #[derive(FromRow)]
    struct AccBal {
        id: i64,
        name: String,
        #[sqlx(rename = "type")]
        kind: String,
        opening_bal: f64,
    }
    let accounts: Vec<AccBal> = sqlx::query_as::<_, AccBal>(
        "SELECT id, name, type, opening_bal FROM accounts WHERE is_active = 1",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let mut assets: Vec<PLLine> = Vec::new();
    for acc in &accounts {
        let (income,): (f64,) = sqlx::query_as(
            "SELECT COALESCE(SUM(amount), 0.0) FROM cashbook
             WHERE account_id = ? AND type = 'income' AND entry_date <= ?",
        )
        .bind(acc.id)
        .bind(&as_of_date)
        .fetch_one(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

        let (expense,): (f64,) = sqlx::query_as(
            "SELECT COALESCE(SUM(amount), 0.0) FROM cashbook
             WHERE account_id = ? AND type = 'expense' AND entry_date <= ?",
        )
        .bind(acc.id)
        .bind(&as_of_date)
        .fetch_one(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

        let balance = acc.opening_bal + income - expense;
        let label = match acc.kind.as_str() {
            "cash" => acc.name.clone(),
            "bank" => format!("Bank — {}", acc.name),
            other => format!("{other} — {}", acc.name),
        };
        assets.push(PLLine { label, amount: balance });
    }

    // ── Loans outstanding (active, disbursed on or before as_of_date) ──
    let (loans_outstanding,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(l.amount - COALESCE(rp.paid, 0.0)), 0.0)
         FROM loans l
         LEFT JOIN (
            SELECT loan_id, SUM(principal_paid) AS paid
            FROM loan_repayments
            WHERE repay_date <= ?
            GROUP BY loan_id
         ) rp ON rp.loan_id = l.id
         WHERE l.status = 'active'
           AND (l.disburse_date IS NULL OR l.disburse_date <= ?)",
    )
    .bind(&as_of_date)
    .bind(&as_of_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;
    assets.push(PLLine {
        label: "Loans Outstanding".into(),
        amount: loans_outstanding,
    });

    let (investments_active,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(invested_amount), 0.0) FROM investments
         WHERE status = 'active' AND start_date <= ?",
    )
    .bind(&as_of_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;
    assets.push(PLLine {
        label: "Investments (Active)".into(),
        amount: investments_active,
    });

    let assets_total: f64 = assets.iter().map(|l| l.amount).sum();

    // ── Liabilities: external loans outstanding ─────────────────────
    let (external_outstanding,): (f64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(el.amount - COALESCE(rp.paid, 0.0)), 0.0)
         FROM external_loans el
         LEFT JOIN (
            SELECT loan_id, SUM(principal_paid) AS paid
            FROM external_loan_repayments
            WHERE repay_date <= ?
            GROUP BY loan_id
         ) rp ON rp.loan_id = el.id
         WHERE el.status = 'active' AND el.start_date <= ?",
    )
    .bind(&as_of_date)
    .bind(&as_of_date)
    .fetch_one(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let liabilities = vec![PLLine {
        label: "External Loans Outstanding".into(),
        amount: external_outstanding,
    }];
    let liabilities_total: f64 = liabilities.iter().map(|l| l.amount).sum();

    Ok(BalanceSheet {
        as_of_date,
        assets,
        assets_total,
        liabilities,
        liabilities_total,
        net_worth: assets_total - liabilities_total,
    })
}

#[tauri::command]
pub async fn get_collection_report(
    pool: State<'_, SqlitePool>,
    month: String,
) -> Result<CollectionReport, String> {
    let rows = sqlx::query_as::<_, TickRow>(
        "SELECT m.id                              AS member_id,
                m.member_code                     AS member_code,
                m.name                            AS name,
                m.fixed_monthly_amount            AS expected,
                COALESCE(t.amount, 0)             AS paid,
                COALESCE(t.penalty, 0)            AS penalty,
                CASE WHEN t.id IS NOT NULL THEN 1 ELSE 0 END AS is_paid,
                t.txn_date                        AS paid_date,
                t.receipt_no                      AS receipt_no
         FROM members m
         LEFT JOIN transactions t
                ON t.member_id = m.id
               AND t.month_for = ?
         WHERE m.is_active = 1
         ORDER BY m.member_code ASC",
    )
    .bind(&month)
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let total_expected: f64 = rows.iter().map(|r| r.expected).sum();
    let total_collected: f64 = rows.iter().map(|r| r.paid).sum();
    let total_penalty: f64 = rows.iter().map(|r| r.penalty).sum();
    let members_paid: i64 = rows.iter().filter(|r| r.is_paid == 1).count() as i64;
    let members_pending: i64 = rows.len() as i64 - members_paid;

    Ok(CollectionReport {
        month,
        total_expected,
        total_collected,
        total_penalty,
        members_paid,
        members_pending,
        rows,
    })
}

/// Members whose savings term matures within the next 90 days, with the
/// total saved so far and the expected total at maturity. Maturity is
/// computed as join_date + savings_term_months.
#[tauri::command]
pub async fn get_maturity_report(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<MaturityRow>, String> {
    #[derive(FromRow)]
    struct Row {
        id: i64,
        member_code: String,
        name: String,
        join_date: String,
        savings_term_months: i64,
        fixed_monthly_amount: f64,
    }
    let members: Vec<Row> = sqlx::query_as::<_, Row>(
        "SELECT id, member_code, name, join_date, savings_term_months, fixed_monthly_amount
         FROM members WHERE is_active = 1",
    )
    .fetch_all(&*pool)
    .await
    .map_err(|e| format!("db error: {e}"))?;

    let today = Local::now().date_naive();
    let horizon = today + chrono::Duration::days(90);

    let mut out: Vec<MaturityRow> = Vec::new();
    for m in members {
        let join = match NaiveDate::parse_from_str(&m.join_date, "%Y-%m-%d") {
            Ok(d) => d,
            Err(_) => continue, // skip malformed join_date rather than fail the whole report
        };
        let maturity = match join.checked_add_months(Months::new(m.savings_term_months as u32)) {
            Some(d) => d,
            None => continue,
        };
        if maturity < today || maturity > horizon {
            continue;
        }

        let (total_saved,): (f64,) = sqlx::query_as(
            "SELECT COALESCE(SUM(amount), 0.0) FROM transactions WHERE member_id = ?",
        )
        .bind(m.id)
        .fetch_one(&*pool)
        .await
        .map_err(|e| format!("db error: {e}"))?;

        let expected_total = m.fixed_monthly_amount * m.savings_term_months as f64;
        let days_to_maturity = (maturity - today).num_days();

        out.push(MaturityRow {
            member_id: m.id,
            member_code: m.member_code,
            name: m.name,
            join_date: m.join_date,
            savings_term_months: m.savings_term_months,
            fixed_monthly_amount: m.fixed_monthly_amount,
            maturity_date: maturity.format("%Y-%m-%d").to_string(),
            days_to_maturity,
            total_saved,
            expected_total,
        });
    }

    out.sort_by_key(|r| r.days_to_maturity);
    Ok(out)
}
