-- Monthly budget tracker (Budget).
--   budget_items         recurring items (Rent; Utilities with Cook, Wi-Fi, Electricity;
--                        Credit card bill...) carried into every month while they run
--   budget_item_amounts  each item's amount from a month onward
--   budget_extras        one-month extras that don't carry over
--   budget_months        per month: salary and opening balance entered by hand,
--                        items and extras ticked off by hand
--   budget_transactions  bank statement and card bill lines, parsed in the browser
--   budget_rules         category corrections the person saved for reuse
-- Months are 'YYYY-MM' text. Re-runnable; plain Postgres (no Supabase-only features).

create table if not exists budget_items (
  user_id      text not null,
  id           text not null,
  name         text not null,
  parent_id    text,                                  -- sub-item of another item (Cook under Utilities)
  category     text not null,
  due_day      int check (due_day between 1 and 31),
  payee        text,                                  -- comma-separated words that identify the payment
  starts_month text not null check (starts_month ~ '^\d{4}-\d{2}$'),
  stops_month  text check (stops_month ~ '^\d{4}-\d{2}$'),  -- last month it applies; null while running
  position     int not null default 0,
  created_at   timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists budget_item_amounts (
  user_id    text not null,
  item_id    text not null,
  from_month text not null check (from_month ~ '^\d{4}-\d{2}$'),
  amount     numeric not null check (amount >= 0),
  primary key (user_id, item_id, from_month)
);

create table if not exists budget_extras (
  user_id    text not null,
  id         text not null,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  name       text not null,
  category   text not null,
  amount     numeric not null check (amount >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists budget_extras_user_month on budget_extras (user_id, month);

create table if not exists budget_months (
  user_id         text not null,
  month           text not null check (month ~ '^\d{4}-\d{2}$'),
  salary          numeric check (salary >= 0),        -- null = use the salary credit found in the statement
  opening_balance numeric,                            -- null = work it out from the statement balance
  paid_by_hand    jsonb not null default '[]'::jsonb, -- ids of items and extras ticked off by hand
  updated_at      timestamptz not null default now(),
  primary key (user_id, month)
);

create table if not exists budget_transactions (
  user_id     text not null,
  txn_key     text not null,                          -- stable per statement line: re-imports add nothing
  account     text not null check (account in ('bank', 'card')),
  occurred_on date not null,
  description text not null,
  merchant    text not null,
  amount      numeric not null check (amount > 0),
  direction   text not null check (direction in ('out', 'in')),
  category    text not null,
  item_id     text,                                   -- tied to a recurring item by hand
  balance     numeric,                                -- running balance after this line, when the statement has one
  sequence    int not null default 0,                 -- line number in the statement
  created_at  timestamptz not null default now(),
  primary key (user_id, txn_key)
);
create index if not exists budget_transactions_user_date on budget_transactions (user_id, occurred_on);
create index if not exists budget_transactions_user_merchant on budget_transactions (user_id, merchant);

create table if not exists budget_rules (
  user_id    text not null,
  pattern    text not null,                           -- lower-case words found in the description
  category   text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, pattern)
);

alter table budget_items enable row level security;
alter table budget_item_amounts enable row level security;
alter table budget_extras enable row level security;
alter table budget_months enable row level security;
alter table budget_transactions enable row level security;
alter table budget_rules enable row level security;
-- No policies: only the server (service role) reads or writes these tables.
