-- Access to every table for the server. New Supabase projects (since 30 May
-- 2026) no longer give their API roles access to new tables, so the server's
-- own key (service_role) was refused: "permission denied for table snapshots".
--
-- Only service_role is named. anon and authenticated get nothing: the browser
-- never talks to the database. A later migration that creates a table grants
-- it the same way (npm test -- database-tables checks).
--
-- Re-runnable; plain Postgres (the role exists there too, see supabase/plain-postgres-roles.sql).
grant select, insert, update, delete on
  app_state, app_state_history, audit_log, broker_connections, budget_extras,
  budget_item_amounts, budget_items, budget_months, budget_rules, budget_salary,
  budget_transactions, error_reports, holding_snapshots, investments,
  kite_connections, kite_mcp_clients, kite_mcp_connections, kite_sync_tokens,
  mcp_oauth_clients, members, mf_orders, mf_plan_transactions, mf_plans,
  person_databases, schema_migrations, sip_events, sips, snapshots, stock_trades
to service_role;

grant execute on function ingest_snapshot(text, jsonb) to service_role;
