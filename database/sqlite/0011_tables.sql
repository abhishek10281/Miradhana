-- Miradhana's tables for SQLite: what supabase/migrations/0001 to 0011 create on Postgres.
--
-- SQLite keeps any type name, and src/lib/sqliteDb.ts reads these to convert values:
-- json_text, time_text (UTC, as 2026-01-31T10:00:00.000Z), date_text, boolean (0 or 1), numeric.
-- A name with "text" in it keeps the value as text, exactly as written.
-- Saving a snapshot and logging settings changes happen in src/lib/tableRest.ts, not in triggers.
--
-- Every statement is safe to run twice. A later Postgres migration that changes a table
-- needs a file with the same number here.

create table if not exists schema_migrations (
  filename text not null primary key,
  checksum text,
  applied_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists members (
  email text not null primary key check (email = lower(email)),
  invited_by text not null,
  invited_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  note text
);

create table if not exists kite_connections (
  user_id text not null primary key,
  api_key text not null,
  api_secret_enc text not null,
  access_token_enc text,
  kite_user_id text,
  kite_user_name text,
  token_expires_at time_text,
  last_sync_at time_text,
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists snapshots (
  id text not null primary key,
  user_id text not null,
  taken_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  source text not null default 'kite',
  mf_invested numeric not null default 0,
  mf_current numeric not null default 0,
  stocks_invested numeric not null default 0,
  stocks_current numeric not null default 0,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists snapshots_user_taken on snapshots (user_id, taken_at desc);

create table if not exists holding_snapshots (
  snapshot_id text not null,
  kind text not null check (kind in ('mf', 'stock')),
  instrument_id text not null,
  broker text not null default 'manual',
  name text not null,
  category text,
  units numeric not null default 0,
  invested numeric not null default 0,
  "current" numeric not null default 0,
  extra json_text,
  primary key (snapshot_id, kind, instrument_id, broker),
  foreign key (snapshot_id) references snapshots (id) on delete cascade
);

create table if not exists investments (
  id integer primary key autoincrement not null,
  user_id text not null,
  snapshot_id text,
  "at" time_text not null,
  kind text not null check (kind in ('mf', 'stock')),
  instrument_id text not null,
  name text not null,
  "type" text not null check ("type" in ('opening', 'invest', 'withdraw', 'exit')),
  amount numeric not null,
  units_delta numeric,
  broker text,
  foreign key (snapshot_id) references snapshots (id) on delete cascade
);
create index if not exists investments_user_at on investments (user_id, "at" desc);

create table if not exists sips (
  user_id text not null,
  fund_id text not null,
  fund text,
  amount numeric not null default 0,
  status text not null default 'active',
  step_up boolean not null default 0,
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, fund_id)
);

create table if not exists sip_events (
  id integer primary key autoincrement not null,
  user_id text not null,
  "at" time_text not null,
  fund_id text not null,
  fund text,
  event text not null check (event in ('started', 'amount_changed', 'paused', 'resumed', 'stopped', 'step_up_on', 'step_up_off')),
  old_amount numeric,
  new_amount numeric
);
create index if not exists sip_events_user_at on sip_events (user_id, "at" desc);

create table if not exists app_state (
  user_id text not null,
  "key" text not null,
  value json_text not null,
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, "key")
);

create table if not exists app_state_history (
  id integer primary key autoincrement not null,
  user_id text not null,
  "key" text not null,
  value json_text not null,
  changed_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists kite_mcp_clients (
  redirect_uri text not null primary key,
  client_id text not null,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists kite_mcp_connections (
  user_id text not null primary key,
  access_token_enc text,
  token_expires_at time_text,
  kite_user_id text,
  kite_user_name text,
  connected_at time_text,
  last_sync_at time_text,
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists mf_orders (
  user_id text not null,
  order_key text not null,
  broker text not null default 'zerodha',
  source text not null,
  fund_id text,
  fund text,
  transaction_type text not null,
  is_sip boolean,
  status text,
  amount numeric,
  units numeric,
  nav numeric,
  traded_on date_text not null,
  folio text,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, order_key)
);
create index if not exists mf_orders_user_date on mf_orders (user_id, traded_on);

create table if not exists budget_items (
  user_id text not null,
  id text not null,
  name text not null,
  parent_id text,
  category text not null,
  due_day int check (due_day between 1 and 31),
  payee text,
  starts_month text not null check (starts_month glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  stops_month text check (stops_month glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  "position" int not null default 0,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  is_group boolean not null default 0,
  primary key (user_id, id)
);

create table if not exists budget_item_amounts (
  user_id text not null,
  item_id text not null,
  from_month text not null check (from_month glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  amount numeric not null check (amount >= 0),
  primary key (user_id, item_id, from_month)
);

create table if not exists budget_extras (
  user_id text not null,
  id text not null,
  "month" text not null check ("month" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  name text not null,
  category text not null,
  amount numeric not null check (amount >= 0),
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, id)
);
create index if not exists budget_extras_user_month on budget_extras (user_id, "month");

create table if not exists budget_months (
  user_id text not null,
  "month" text not null check ("month" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  salary numeric check (salary >= 0),
  opening_balance numeric,
  paid_by_hand json_text not null default '[]',
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, "month")
);

create table if not exists budget_transactions (
  user_id text not null,
  txn_key text not null,
  account text not null check (account in ('bank', 'card')),
  occurred_on date_text not null,
  description text not null,
  merchant text not null,
  amount numeric not null check (amount > 0),
  direction text not null check (direction in ('out', 'in')),
  category text not null,
  item_id text,
  balance numeric,
  "sequence" int not null default 0,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, txn_key)
);
create index if not exists budget_transactions_user_date on budget_transactions (user_id, occurred_on);
create index if not exists budget_transactions_user_merchant on budget_transactions (user_id, merchant);

create table if not exists budget_rules (
  user_id text not null,
  pattern text not null,
  category text not null,
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, pattern)
);

create table if not exists budget_salary (
  user_id text not null,
  from_month text not null check (from_month glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  amount numeric not null check (amount >= 0),
  credit_day int check (credit_day between 1 and 31),
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, from_month)
);

create table if not exists audit_log (
  id integer primary key autoincrement not null,
  "at" time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor text not null,
  action text not null,
  target text,
  detail json_text
);
create index if not exists audit_log_actor_at on audit_log (actor, "at" desc);
create index if not exists audit_log_at on audit_log ("at" desc);

create table if not exists error_reports (
  id integer primary key autoincrement not null,
  "at" time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  source text not null check (source in ('client', 'server')),
  kind text not null,
  message text not null,
  path text,
  digest text
);
create index if not exists error_reports_at on error_reports ("at" desc);

create table if not exists stock_trades (
  user_id text not null,
  trade_key text not null,
  broker text not null default 'zerodha',
  source text not null default 'import',
  symbol text not null,
  isin text,
  exchange text,
  transaction_type text not null,
  quantity numeric not null,
  price numeric not null,
  traded_on date_text not null,
  order_id text,
  trade_id text,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, trade_key)
);
create index if not exists stock_trades_user_symbol_date on stock_trades (user_id, symbol, traded_on);

create table if not exists kite_sync_tokens (
  user_id text not null primary key,
  token_hash text not null unique,
  token_hint text not null,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at time_text
);

create table if not exists mf_plans (
  user_id text not null,
  id text not null,
  kind text not null check (kind in ('swp', 'stp')),
  from_fund_id text not null,
  from_fund text,
  to_fund_id text,
  to_fund text,
  amount numeric check (amount is null or amount > 0),
  units numeric check (units is null or units > 0),
  day_of_month int not null check (day_of_month between 1 and 31),
  starts_on date_text not null,
  ends_on date_text,
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, id)
);

create table if not exists mf_plan_transactions (
  user_id text not null,
  order_id text not null,
  kind text not null check (kind in ('redemption', 'switch_out', 'switch_in')),
  traded_on date_text not null,
  fund_id text,
  fund text not null,
  amount numeric not null check (amount >= 0),
  units numeric,
  nav numeric,
  plan_id text,
  source text not null default 'coin' check (source in ('coin', 'manual', 'paste')),
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, order_id, kind)
);
create index if not exists mf_plan_transactions_user_date on mf_plan_transactions (user_id, traded_on);

create table if not exists broker_connections (
  user_id text not null,
  id text not null,
  broker text not null,
  method text not null check (method in ('mcp-oauth', 'api-key', 'upload')),
  server_url text,
  client_id text,
  access_token_enc text,
  refresh_token_enc text,
  token_expires_at time_text,
  account_id text,
  account_name text,
  status text not null default 'connected',
  status_detail text,
  connected_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_synced_at time_text,
  updated_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (user_id, id)
);

create table if not exists mcp_oauth_clients (
  server_url text not null,
  redirect_uri text not null,
  client_id text not null,
  created_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (server_url, redirect_uri)
);
