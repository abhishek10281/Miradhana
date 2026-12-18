-- Withdrawal and transfer plans for mutual funds (SWP and STP), and the
-- redemptions and switches that carry them out.
--
-- mf_plans: what the person set up. An SWP takes a fixed amount (or a fixed
-- number of units) out of one fund each month on a set day; an STP moves a
-- fixed amount from one fund to another each month.
--
-- mf_plan_transactions: redemptions and switches as they happened, recorded
-- from Zerodha Coin's order history (POST /api/finance/coin-ingest with the
-- Kite sync token), typed in by hand or pasted as a table. One row per order
-- and leg: a switch has a switch-out and a switch-in leg that can share
-- Coin's order id, so the key is (user_id, order_id, kind) and recording the
-- same order again adds nothing.
--
-- Re-runnable; plain Postgres (no Supabase-only features).
create table if not exists mf_plans (
  user_id       text not null,
  id            text not null,
  kind          text not null check (kind in ('swp', 'stp')),
  from_fund_id  text not null,                -- fund ISIN as Kite gives it
  from_fund     text,
  to_fund_id    text,                         -- STP only
  to_fund       text,
  amount        numeric check (amount is null or amount > 0),   -- rupees a month, or null when units are set
  units         numeric check (units is null or units > 0),     -- SWP by units
  day_of_month  integer not null check (day_of_month between 1 and 31),
  starts_on     date not null,
  ends_on       date,
  status        text not null default 'active' check (status in ('active', 'paused')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists mf_plan_transactions (
  user_id       text not null,
  order_id      text not null,               -- Coin's order id, or 'manual-...' for rows typed in
  kind          text not null check (kind in ('redemption', 'switch_out', 'switch_in')),
  traded_on     date not null,
  fund_id       text,                        -- ISIN when known
  fund          text not null,
  amount        numeric not null check (amount >= 0),
  units         numeric,
  nav           numeric,
  plan_id       text,                        -- the plan it belongs to, when known
  source        text not null default 'coin' check (source in ('coin', 'manual', 'paste')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, order_id, kind)
);
create index if not exists mf_plan_transactions_user_date on mf_plan_transactions (user_id, traded_on);

alter table mf_plans enable row level security;
alter table mf_plan_transactions enable row level security;
-- No policies: only the server (service role) reads or writes these tables.
