-- Budget setup (Budget → Your setup).
--   budget_salary        the fixed monthly salary from a month onward, until the next
--                        change (a hike from April keeps earlier months as they were),
--                        with the day it's usually credited
--   budget_items.is_group  marks a group heading (Home, Family, Utilities...) so a group
--                        can exist before it has items in it
-- Categories are free text (no check constraint), so Home loan, Family, Insurance and
-- Subscriptions need no change here. Months are 'YYYY-MM' text.
-- Re-runnable; plain Postgres (no Supabase-only features).

create table if not exists budget_salary (
  user_id    text not null,
  from_month text not null check (from_month ~ '^\d{4}-\d{2}$'),
  amount     numeric not null check (amount >= 0),
  credit_day int check (credit_day between 1 and 31),
  updated_at timestamptz not null default now(),
  primary key (user_id, from_month)
);

alter table budget_items add column if not exists is_group boolean not null default false;

alter table budget_salary enable row level security;
-- No policies: only the server (service role) reads or writes this table.
