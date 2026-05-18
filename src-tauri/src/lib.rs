mod commands;
mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let handle = app.handle().clone();
            // Open the SQLite pool and run migrations before any command can fire.
            // block_on is fine here: setup runs once on the main thread at startup.
            tauri::async_runtime::block_on(async move {
                let pool = db::create_pool(&handle)
                    .await
                    .expect("failed to open sqlite database");
                // run_migrations takes the pool by value (Arc clone is cheap);
                // we keep the original for handle.manage().
                db::run_migrations(pool.clone())
                    .await
                    .expect("failed to run database migrations");
                handle.manage(pool);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // ── Auth (5) ────────────────────────────────────────────
            commands::auth::verify_pin,
            commands::auth::change_pin,
            commands::auth::create_user,
            commands::auth::list_users,
            commands::auth::toggle_user_active,
            // ── Members (7) ─────────────────────────────────────────
            commands::members::get_members,
            commands::members::get_member,
            commands::members::create_member,
            commands::members::update_member,
            commands::members::delete_member,
            commands::members::get_member_statement,
            commands::members::import_members_csv,
            // ── Transactions (4) ────────────────────────────────────
            commands::transactions::record_payment,
            commands::transactions::get_transactions,
            commands::transactions::get_tick_sheet,
            commands::transactions::get_defaulters,
            // ── Loans (8) ───────────────────────────────────────────
            commands::loans::get_loans,
            commands::loans::get_loan,
            commands::loans::create_loan,
            commands::loans::approve_loan,
            commands::loans::disburse_loan,
            commands::loans::record_repayment,
            commands::loans::get_loan_schedule,
            commands::loans::check_loan_eligibility,
            // ── Cash book (4) ───────────────────────────────────────
            commands::cashbook::get_accounts,
            commands::cashbook::get_cashbook,
            commands::cashbook::get_account_balance,
            commands::cashbook::create_account,
            // ── Expenses (4) ────────────────────────────────────────
            commands::expenses::create_expense,
            commands::expenses::get_expenses,
            commands::expenses::get_expense_categories,
            commands::expenses::create_expense_category,
            // ── Investments (3) ─────────────────────────────────────
            commands::investments::get_investments,
            commands::investments::create_investment,
            commands::investments::record_investment_return,
            // ── External loans (3) ──────────────────────────────────
            commands::external_loans::get_external_loans,
            commands::external_loans::create_external_loan,
            commands::external_loans::record_external_repayment,
            // ── Reports (5) ─────────────────────────────────────────
            commands::reports::get_dashboard_kpis,
            commands::reports::get_pl_statement,
            commands::reports::get_balance_sheet,
            commands::reports::get_collection_report,
            commands::reports::get_maturity_report,
            // ── Settings & backup (6) ───────────────────────────────
            commands::settings::get_settings,
            commands::settings::update_setting,
            commands::settings::is_setup_complete,
            commands::settings::export_backup,
            commands::settings::import_backup,
            commands::settings::get_app_version,
            // ── Audit log (2) ───────────────────────────────────────
            commands::audit::get_audit_log,
            commands::audit::get_recent_activity,
            // ── Customers (5) ───────────────────────────────────────
            commands::customers::get_customers,
            commands::customers::get_customer,
            commands::customers::create_customer,
            commands::customers::update_customer,
            commands::customers::get_customer_statement,
            // ── Customer loans / Lender mode (6) ────────────────────
            commands::customer_loans::get_customer_loans,
            commands::customer_loans::get_customer_loan_schedule,
            commands::customer_loans::create_customer_loan,
            commands::customer_loans::record_customer_repayment,
            commands::customer_loans::get_overdue_loans,
            commands::customer_loans::calculate_outstanding,
            // ── Financer mode (7) ───────────────────────────────────
            commands::financer::get_products,
            commands::financer::create_product,
            commands::financer::update_product,
            commands::financer::get_financer_loans,
            commands::financer::create_financer_loan,
            commands::financer::record_financer_repayment,
            commands::financer::mark_repossessed,
            // ── Collections (7) ─────────────────────────────────────
            commands::collections::get_routes,
            commands::collections::create_route,
            commands::collections::generate_collection_sheet,
            commands::collections::get_collection_sheet,
            commands::collections::mark_collected,
            commands::collections::submit_sheet,
            commands::collections::get_daily_summary,
            // ── Profiles / Multi-org (4) ────────────────────────────
            commands::profiles::list_profiles,
            commands::profiles::create_profile,
            commands::profiles::delete_profile,
            commands::profiles::switch_profile,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
