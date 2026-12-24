-- Miradhana's tables for MySQL 8 and MariaDB 10.6 or later: what supabase/migrations/0001 to 0011 create on Postgres.
--
-- Not a copy of them, because these databases differ:
-- * a column in a key needs a length, so ids are varchar; a value that doesn't fit is an error, never cut short
-- * the binary collation keeps comparing text exactly, as Postgres does
-- * times are kept in UTC; numbers in decimal, never floating point
-- * json columns carry the comment 'json', because MariaDB reports them as plain text
-- * audit_log.action isn't limited to a list here: src/lib/audit.ts decides what may be written
-- * saving a snapshot and logging settings changes happen in src/lib/mysqlRest.ts, not in functions or triggers
--
-- Table changes can't be rolled back on MySQL, so every statement must be safe to run twice.
-- A later Postgres migration that changes a table needs a file with the same number here.

create table if not exists schema_migrations (
  filename varchar(200) primary key,
  checksum varchar(64),
  applied_at datetime(6) not null default current_timestamp(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists members (
  email varchar(254) primary key check (email = lower(email)),
  invited_by varchar(254) not null,
  invited_at datetime(6) not null default current_timestamp(6),
  note text
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists kite_connections (
  user_id varchar(254) primary key,
  api_key text not null,
  api_secret_enc text not null,
  access_token_enc text,
  kite_user_id text,
  kite_user_name text,
  token_expires_at datetime(6),
  last_sync_at datetime(6),
  updated_at datetime(6) not null default current_timestamp(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists snapshots (
  id char(36) primary key,
  user_id varchar(254) not null,
  taken_at datetime(6) not null default current_timestamp(6),
  source varchar(50) not null default 'kite',
  mf_invested decimal(38, 12) not null default 0,
  mf_current decimal(38, 12) not null default 0,
  stocks_invested decimal(38, 12) not null default 0,
  stocks_current decimal(38, 12) not null default 0,
  created_at datetime(6) not null default current_timestamp(6),
  index snapshots_user_taken (user_id, taken_at desc)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists holding_snapshots (
  snapshot_id char(36) not null,
  kind varchar(10) not null check (kind in ('mf', 'stock')),
  instrument_id varchar(200) not null,
  broker varchar(50) not null default 'manual',
  name text not null,
  category text,
  units decimal(38, 12) not null default 0,
  invested decimal(38, 12) not null default 0,
  `current` decimal(38, 12) not null default 0,
  extra json comment 'json',
  primary key (snapshot_id, kind, instrument_id, broker),
  foreign key (snapshot_id) references snapshots (id) on delete cascade
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists investments (
  id bigint not null auto_increment primary key,
  user_id varchar(254) not null,
  snapshot_id char(36),
  `at` datetime(6) not null,
  kind varchar(10) not null check (kind in ('mf', 'stock')),
  instrument_id varchar(200) not null,
  name text not null,
  `type` varchar(20) not null check (`type` in ('opening', 'invest', 'withdraw', 'exit')),
  amount decimal(38, 12) not null,
  units_delta decimal(38, 12),
  broker varchar(50),
  index investments_user_at (user_id, `at` desc),
  foreign key (snapshot_id) references snapshots (id) on delete cascade
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists sips (
  user_id varchar(254) not null,
  fund_id varchar(200) not null,
  fund text,
  amount decimal(38, 12) not null default 0,
  status varchar(20) not null default 'active',
  step_up tinyint(1) not null default 0,
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, fund_id)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists sip_events (
  id bigint not null auto_increment primary key,
  user_id varchar(254) not null,
  `at` datetime(6) not null,
  fund_id varchar(200) not null,
  fund text,
  event varchar(20) not null check (event in ('started', 'amount_changed', 'paused', 'resumed', 'stopped', 'step_up_on', 'step_up_off')),
  old_amount decimal(38, 12),
  new_amount decimal(38, 12),
  index sip_events_user_at (user_id, `at` desc)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists app_state (
  user_id varchar(254) not null,
  `key` varchar(200) not null,
  value json not null comment 'json',
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, `key`)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists app_state_history (
  id bigint not null auto_increment primary key,
  user_id varchar(254) not null,
  `key` varchar(200) not null,
  value json not null comment 'json',
  changed_at datetime(6) not null default current_timestamp(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists kite_mcp_clients (
  redirect_uri varchar(750) primary key,
  client_id text not null,
  created_at datetime(6) not null default current_timestamp(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists kite_mcp_connections (
  user_id varchar(254) primary key,
  access_token_enc text,
  token_expires_at datetime(6),
  kite_user_id text,
  kite_user_name text,
  connected_at datetime(6),
  last_sync_at datetime(6),
  updated_at datetime(6) not null default current_timestamp(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists mf_orders (
  user_id varchar(254) not null,
  order_key varchar(300) not null,
  broker varchar(50) not null default 'zerodha',
  source varchar(20) not null,
  fund_id varchar(200),
  fund text,
  transaction_type varchar(20) not null,
  is_sip tinyint(1),
  status varchar(100),
  amount decimal(38, 12),
  units decimal(38, 12),
  nav decimal(38, 12),
  traded_on date not null,
  folio text,
  created_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, order_key),
  index mf_orders_user_date (user_id, traded_on)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_items (
  user_id varchar(254) not null,
  id varchar(200) not null,
  name text not null,
  parent_id varchar(200),
  category text not null,
  due_day int check (due_day between 1 and 31),
  payee text,
  starts_month varchar(7) not null check (starts_month regexp '^[0-9]{4}-[0-9]{2}$'),
  stops_month varchar(7) check (stops_month regexp '^[0-9]{4}-[0-9]{2}$'),
  `position` int not null default 0,
  created_at datetime(6) not null default current_timestamp(6),
  is_group tinyint(1) not null default 0,
  primary key (user_id, id)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_item_amounts (
  user_id varchar(254) not null,
  item_id varchar(200) not null,
  from_month varchar(7) not null check (from_month regexp '^[0-9]{4}-[0-9]{2}$'),
  amount decimal(38, 12) not null check (amount >= 0),
  primary key (user_id, item_id, from_month)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_extras (
  user_id varchar(254) not null,
  id varchar(200) not null,
  `month` varchar(7) not null check (`month` regexp '^[0-9]{4}-[0-9]{2}$'),
  name text not null,
  category text not null,
  amount decimal(38, 12) not null check (amount >= 0),
  created_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, id),
  index budget_extras_user_month (user_id, `month`)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_months (
  user_id varchar(254) not null,
  `month` varchar(7) not null check (`month` regexp '^[0-9]{4}-[0-9]{2}$'),
  salary decimal(38, 12) check (salary >= 0),
  opening_balance decimal(38, 12),
  paid_by_hand json not null default (json_array()) comment 'json',
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, `month`)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_transactions (
  user_id varchar(254) not null,
  txn_key varchar(500) not null,
  account varchar(10) not null check (account in ('bank', 'card')),
  occurred_on date not null,
  description text not null,
  merchant varchar(500) not null,
  amount decimal(38, 12) not null check (amount > 0),
  direction varchar(5) not null check (direction in ('out', 'in')),
  category text not null,
  item_id varchar(200),
  balance decimal(38, 12),
  `sequence` int not null default 0,
  created_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, txn_key),
  index budget_transactions_user_date (user_id, occurred_on),
  index budget_transactions_user_merchant (user_id, merchant)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_rules (
  user_id varchar(254) not null,
  pattern varchar(500) not null,
  category text not null,
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, pattern)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists budget_salary (
  user_id varchar(254) not null,
  from_month varchar(7) not null check (from_month regexp '^[0-9]{4}-[0-9]{2}$'),
  amount decimal(38, 12) not null check (amount >= 0),
  credit_day int check (credit_day between 1 and 31),
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, from_month)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists audit_log (
  id bigint not null auto_increment primary key,
  `at` datetime(6) not null default current_timestamp(6),
  actor varchar(254) not null,
  action varchar(50) not null,
  target text,
  detail json comment 'json',
  index audit_log_actor_at (actor, `at` desc),
  index audit_log_at (`at` desc)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists error_reports (
  id bigint not null auto_increment primary key,
  `at` datetime(6) not null default current_timestamp(6),
  source varchar(10) not null check (source in ('client', 'server')),
  kind text not null,
  message text not null,
  path text,
  digest text,
  index error_reports_at (`at` desc)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists stock_trades (
  user_id varchar(254) not null,
  trade_key varchar(300) not null,
  broker varchar(50) not null default 'zerodha',
  source varchar(20) not null default 'import',
  symbol varchar(100) not null,
  isin varchar(20),
  exchange varchar(20),
  transaction_type varchar(20) not null,
  quantity decimal(38, 12) not null,
  price decimal(38, 12) not null,
  traded_on date not null,
  order_id text,
  trade_id text,
  created_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, trade_key),
  index stock_trades_user_symbol_date (user_id, symbol, traded_on)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists kite_sync_tokens (
  user_id varchar(254) primary key,
  token_hash varchar(128) not null unique,
  token_hint varchar(10) not null,
  created_at datetime(6) not null default current_timestamp(6),
  last_used_at datetime(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists mf_plans (
  user_id varchar(254) not null,
  id varchar(200) not null,
  kind varchar(5) not null check (kind in ('swp', 'stp')),
  from_fund_id varchar(200) not null,
  from_fund text,
  to_fund_id varchar(200),
  to_fund text,
  amount decimal(38, 12) check (amount is null or amount > 0),
  units decimal(38, 12) check (units is null or units > 0),
  day_of_month int not null check (day_of_month between 1 and 31),
  starts_on date not null,
  ends_on date,
  status varchar(10) not null default 'active' check (status in ('active', 'paused')),
  created_at datetime(6) not null default current_timestamp(6),
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, id)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists mf_plan_transactions (
  user_id varchar(254) not null,
  order_id varchar(300) not null,
  kind varchar(20) not null check (kind in ('redemption', 'switch_out', 'switch_in')),
  traded_on date not null,
  fund_id varchar(200),
  fund text not null,
  amount decimal(38, 12) not null check (amount >= 0),
  units decimal(38, 12),
  nav decimal(38, 12),
  plan_id varchar(200),
  source varchar(10) not null default 'coin' check (source in ('coin', 'manual', 'paste')),
  created_at datetime(6) not null default current_timestamp(6),
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, order_id, kind),
  index mf_plan_transactions_user_date (user_id, traded_on)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists broker_connections (
  user_id varchar(254) not null,
  id varchar(100) not null,
  broker varchar(50) not null,
  method varchar(20) not null check (method in ('mcp-oauth', 'api-key', 'upload')),
  server_url text,
  client_id text,
  access_token_enc text,
  refresh_token_enc text,
  token_expires_at datetime(6),
  account_id text,
  account_name text,
  status varchar(30) not null default 'connected',
  status_detail text,
  connected_at datetime(6) not null default current_timestamp(6),
  last_synced_at datetime(6),
  updated_at datetime(6) not null default current_timestamp(6),
  primary key (user_id, id)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;

create table if not exists mcp_oauth_clients (
  server_url varchar(250) not null,
  redirect_uri varchar(500) not null,
  client_id text not null,
  created_at datetime(6) not null default current_timestamp(6),
  primary key (server_url, redirect_uri)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;
