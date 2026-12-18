-- Miradhana: per-user finance history, invites and Kite connections.
--
-- Every row belongs to a user, identified by their Google email (lowercase).
-- The server is the only client: RLS is on with no policies, so the public
-- anon key can read or write nothing; the server uses the service role key
-- and scopes every query to the signed-in user.

-- Invite list. Owners come from the MIRADHANA_OWNER_EMAILS env var; everyone
-- else must be a member here to sign in.
create table if not exists members (
  email text primary key check (email = lower(email)),
  invited_by text not null,
  invited_at timestamptz not null default now(),
  note text
);

-- Each user's own Kite Connect app (Personal plan) and today's session.
-- Secrets and tokens are encrypted by the server (AES-256-GCM) before they
-- reach the database; the key never leaves the server's environment.
create table if not exists kite_connections (
  user_id text primary key,
  api_key text not null,
  api_secret_enc text not null,
  access_token_enc text,
  kite_user_id text,
  kite_user_name text,
  token_expires_at timestamptz,
  last_sync_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  taken_at timestamptz not null default now(),
  source text not null default 'kite',
  mf_invested numeric not null default 0,
  mf_current numeric not null default 0,
  stocks_invested numeric not null default 0,
  stocks_current numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists snapshots_user_taken on snapshots (user_id, taken_at desc);

create table if not exists holding_snapshots (
  snapshot_id uuid not null references snapshots (id) on delete cascade,
  kind text not null check (kind in ('mf', 'stock')),
  instrument_id text not null,           -- ISIN for funds, symbol for stocks
  name text not null,
  category text,                         -- Equity / Debt / Gold, or Stock / ETF
  units numeric not null default 0,
  invested numeric not null default 0,
  current numeric not null default 0,
  extra jsonb,                           -- avg/last price, folio, exchange, day change
  primary key (snapshot_id, kind, instrument_id)
);

-- Money in and out, derived from the change in invested amount per holding.
create table if not exists investments (
  id bigint generated always as identity primary key,
  user_id text not null,
  snapshot_id uuid references snapshots (id) on delete cascade,
  at timestamptz not null,
  kind text not null check (kind in ('mf', 'stock')),
  instrument_id text not null,
  name text not null,
  type text not null check (type in ('opening', 'invest', 'withdraw', 'exit')),
  amount numeric not null,               -- positive = put in, negative = taken out
  units_delta numeric
);
create index if not exists investments_user_at on investments (user_id, at desc);

-- Current SIP book and its change log.
create table if not exists sips (
  user_id text not null,
  fund_id text not null,
  fund text,
  amount numeric not null default 0,
  status text not null default 'active', -- active / paused / stopped
  step_up boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, fund_id)
);

create table if not exists sip_events (
  id bigint generated always as identity primary key,
  user_id text not null,
  at timestamptz not null,
  fund_id text not null,
  fund text,
  event text not null check (event in ('started', 'amount_changed', 'paused', 'resumed', 'stopped', 'step_up_on', 'step_up_off')),
  old_amount numeric,
  new_amount numeric
);
create index if not exists sip_events_user_at on sip_events (user_id, at desc);

-- Planner settings, simulator dials and other app settings, synced across devices.
create table if not exists app_state (
  user_id text not null,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table if not exists app_state_history (
  id bigint generated always as identity primary key,
  user_id text not null,
  key text not null,
  value jsonb not null,
  changed_at timestamptz not null default now()
);

create or replace function app_state_log() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.value is distinct from old.value then
    insert into app_state_history (user_id, key, value, changed_at) values (new.user_id, new.key, new.value, new.updated_at);
  end if;
  return new;
end $$;

drop trigger if exists app_state_log on app_state;
create trigger app_state_log after insert or update on app_state
  for each row execute function app_state_log();

alter table members enable row level security;
alter table kite_connections enable row level security;
alter table snapshots enable row level security;
alter table holding_snapshots enable row level security;
alter table investments enable row level security;
alter table sips enable row level security;
alter table sip_events enable row level security;
alter table app_state enable row level security;
alter table app_state_history enable row level security;

/*
  ingest_snapshot(p_user text, payload jsonb) -> snapshot id

  payload = {
    "taken_at": "2026-12-14T16:00:00+05:30",       -- optional, default now()
    "source": "kite",
    "funds":  [{ "id", "name", "category", "units", "invested", "current", "extra" }],
    "stocks": [{ "id", "name", "category", "units", "invested", "current", "extra" }],
    "sips":   [{ "fund_id", "fund", "amount", "status", "step_up" }]   -- optional
  }
*/
create or replace function ingest_snapshot(p_user text, payload jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  prev uuid;
  at_ts timestamptz := coalesce((payload->>'taken_at')::timestamptz, now());
  first_run boolean;
  s jsonb;
  old sips%rowtype;
  new_amount numeric;
  new_status text;
  new_step boolean;
  sip_baseline boolean;
begin
  if p_user is null or p_user = '' then raise exception 'user required'; end if;

  select id into prev from snapshots where user_id = p_user and taken_at < at_ts order by taken_at desc limit 1;
  first_run := prev is null;

  insert into snapshots (user_id, taken_at, source) values (p_user, at_ts, coalesce(payload->>'source', 'kite')) returning id into sid;

  insert into holding_snapshots (snapshot_id, kind, instrument_id, name, category, units, invested, current, extra)
  select sid, k.kind, h->>'id', h->>'name', h->>'category',
         coalesce((h->>'units')::numeric, 0), coalesce((h->>'invested')::numeric, 0), coalesce((h->>'current')::numeric, 0), h->'extra'
  from (select 'mf' as kind, jsonb_array_elements(coalesce(payload->'funds', '[]')) as h
        union all
        select 'stock', jsonb_array_elements(coalesce(payload->'stocks', '[]'))) k;

  update snapshots set
    mf_invested = coalesce((select sum(invested) from holding_snapshots where snapshot_id = sid and kind = 'mf'), 0),
    mf_current = coalesce((select sum(current) from holding_snapshots where snapshot_id = sid and kind = 'mf'), 0),
    stocks_invested = coalesce((select sum(invested) from holding_snapshots where snapshot_id = sid and kind = 'stock'), 0),
    stocks_current = coalesce((select sum(current) from holding_snapshots where snapshot_id = sid and kind = 'stock'), 0)
  where id = sid;

  -- Money in / out: compare invested per holding with the previous snapshot.
  insert into investments (user_id, snapshot_id, at, kind, instrument_id, name, type, amount, units_delta)
  select p_user, sid, at_ts, coalesce(n.kind, p.kind), coalesce(n.instrument_id, p.instrument_id), coalesce(n.name, p.name),
         case
           when first_run then 'opening'
           when n.instrument_id is null then 'exit'
           when coalesce(n.invested, 0) >= coalesce(p.invested, 0) then 'invest'
           else 'withdraw'
         end,
         coalesce(n.invested, 0) - coalesce(p.invested, 0),
         coalesce(n.units, 0) - coalesce(p.units, 0)
  from (select * from holding_snapshots where snapshot_id = sid) n
  full join (select * from holding_snapshots where snapshot_id = prev) p
    on p.kind = n.kind and p.instrument_id = n.instrument_id
  where first_run
     or abs(coalesce(n.invested, 0) - coalesce(p.invested, 0)) >= 1;

  -- SIP book: log what changed, then store the new state. A user's very first
  -- SIP list is a baseline (no events), so existing SIPs don't show as "started".
  sip_baseline := not exists (select 1 from sips where user_id = p_user);
  for s in select * from jsonb_array_elements(coalesce(payload->'sips', '[]')) loop
    new_amount := coalesce((s->>'amount')::numeric, 0);
    new_status := coalesce(s->>'status', case when new_amount > 0 then 'active' else 'stopped' end);
    new_step := coalesce((s->>'step_up')::boolean, false);
    select * into old from sips where user_id = p_user and fund_id = s->>'fund_id';

    if not found then
      if not sip_baseline and (new_amount > 0 or new_status = 'paused') then
        insert into sip_events (user_id, at, fund_id, fund, event, old_amount, new_amount)
        values (p_user, at_ts, s->>'fund_id', s->>'fund', case when new_status = 'paused' then 'paused' else 'started' end, null, new_amount);
      end if;
    else
      if old.status <> new_status then
        insert into sip_events (user_id, at, fund_id, fund, event, old_amount, new_amount)
        values (p_user, at_ts, s->>'fund_id', s->>'fund',
                case when new_status = 'paused' then 'paused'
                     when new_status = 'stopped' then 'stopped'
                     when old.status = 'paused' then 'resumed'
                     else 'started' end,
                old.amount, new_amount);
      elsif old.amount <> new_amount then
        insert into sip_events (user_id, at, fund_id, fund, event, old_amount, new_amount)
        values (p_user, at_ts, s->>'fund_id', s->>'fund', 'amount_changed', old.amount, new_amount);
      end if;
      if old.step_up <> new_step then
        insert into sip_events (user_id, at, fund_id, fund, event, old_amount, new_amount)
        values (p_user, at_ts, s->>'fund_id', s->>'fund', case when new_step then 'step_up_on' else 'step_up_off' end, old.amount, new_amount);
      end if;
    end if;

    insert into sips (user_id, fund_id, fund, amount, status, step_up, updated_at)
    values (p_user, s->>'fund_id', s->>'fund', new_amount, new_status, new_step, at_ts)
    on conflict (user_id, fund_id) do update set fund = excluded.fund, amount = excluded.amount, status = excluded.status,
      step_up = excluded.step_up, updated_at = excluded.updated_at;
  end loop;

  -- SIPs that disappeared from the list were cancelled.
  if jsonb_typeof(payload->'sips') = 'array' then
    for old in select * from sips where user_id = p_user and status <> 'stopped'
        and fund_id not in (select x->>'fund_id' from jsonb_array_elements(payload->'sips') x) loop
      insert into sip_events (user_id, at, fund_id, fund, event, old_amount, new_amount)
      values (p_user, at_ts, old.fund_id, old.fund, 'stopped', old.amount, 0);
      update sips set status = 'stopped', amount = 0, updated_at = at_ts where user_id = p_user and fund_id = old.fund_id;
    end loop;
  end if;

  return sid;
end $$;

revoke all on function ingest_snapshot(text, jsonb) from public, anon, authenticated;
