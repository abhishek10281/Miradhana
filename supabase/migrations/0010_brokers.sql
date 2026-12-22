-- Brokers: one consolidated portfolio from several brokers (Zerodha, Groww,
-- Angel One, ...), each holding tagged with the broker it sits at.
--
-- 1. holding_snapshots.broker: every saved holding names its broker. The same
--    fund or stock at two brokers is two rows of one snapshot, so the broker
--    joins the primary key. Existing rows are backfilled from their snapshot's
--    source: Kite reads become 'zerodha', the demo 'demo', everything else
--    (CSV imports, typed in) 'manual'.
-- 2. investments.broker: the money in/out log says which broker's holding
--    moved (backfilled the same way).
-- 3. broker_connections: each person's connections to brokers other than
--    Zerodha (Zerodha keeps kite_connections and kite_mcp_connections).
--    Tokens are AES-256-GCM encrypted by the app (src/lib/crypto.ts).
-- 4. mcp_oauth_clients: the OAuth client Miradhana registered with each MCP
--    server (dynamic client registration), per redirect URL. Shared, holds no
--    one's data.
-- 5. audit_log: 'broker_connected' and 'broker_disconnected' events.
-- 6. ingest_snapshot(): stores the broker of each holding and compares
--    holdings per broker when it works out money in and out.
--
-- Re-runnable; plain Postgres (no Supabase-only features).

-- 1. holding_snapshots.broker
alter table holding_snapshots add column if not exists broker text;
update holding_snapshots as holding
   set broker = case snapshot.source when 'kite' then 'zerodha' when 'demo' then 'demo' else 'manual' end
  from snapshots as snapshot
 where snapshot.id = holding.snapshot_id and holding.broker is null;
update holding_snapshots set broker = 'manual' where broker is null;
alter table holding_snapshots alter column broker set default 'manual';
alter table holding_snapshots alter column broker set not null;

do $$
begin
  if not exists (
    select 1 from information_schema.key_column_usage
     where table_schema = current_schema() and table_name = 'holding_snapshots'
       and constraint_name = 'holding_snapshots_pkey' and column_name = 'broker'
  ) then
    alter table holding_snapshots drop constraint if exists holding_snapshots_pkey;
    alter table holding_snapshots add constraint holding_snapshots_pkey primary key (snapshot_id, kind, instrument_id, broker);
  end if;
end $$;

-- 2. investments.broker
alter table investments add column if not exists broker text;
update investments as movement
   set broker = case snapshot.source when 'kite' then 'zerodha' when 'demo' then 'demo' else 'manual' end
  from snapshots as snapshot
 where snapshot.id = movement.snapshot_id and movement.broker is null;

-- 3. broker_connections
create table if not exists broker_connections (
  user_id           text not null,
  id                text not null,               -- the connection, for now the broker id ('groww', 'angelone')
  broker            text not null,               -- groww | angelone | cas | ...
  method            text not null check (method in ('mcp-oauth', 'api-key', 'upload')),
  server_url        text,                        -- the MCP server, for mcp-oauth
  client_id         text,                        -- the OAuth client the token was issued to (to refresh it)
  access_token_enc  text,                        -- encrypted by the app
  refresh_token_enc text,                        -- encrypted by the app
  token_expires_at  timestamptz,
  account_id        text,                        -- the broker's id for the account, when it says
  account_name      text,
  status            text not null default 'connected',  -- connected | expired | error | no-holdings-tool
  status_detail     text,                        -- one short line for Settings, never a secret
  connected_at      timestamptz not null default now(),
  last_synced_at    timestamptz,                 -- last read that returned holdings
  updated_at        timestamptz not null default now(),
  primary key (user_id, id)
);

-- 4. mcp_oauth_clients
create table if not exists mcp_oauth_clients (
  server_url   text not null,                    -- the MCP server's URL
  redirect_uri text not null,
  client_id    text not null,
  created_at   timestamptz not null default now(),
  primary key (server_url, redirect_uri)
);

alter table broker_connections enable row level security;
alter table mcp_oauth_clients enable row level security;
-- No policies: only the server (service role) reads or writes these tables.

-- 5. audit_log actions
alter table audit_log drop constraint if exists audit_log_action_check;
alter table audit_log add constraint audit_log_action_check check (action in (
  'sign_in', 'kite_connected', 'kite_disconnected', 'member_invited',
  'member_removed', 'data_exported', 'account_deleted',
  'broker_connected', 'broker_disconnected'
));

/*
  6. ingest_snapshot(p_user text, payload jsonb) -> snapshot id

  payload = {
    "taken_at": "2026-12-14T16:00:00+05:30",       -- optional, default now()
    "source": "kite",                               -- kite | brokers | manual | demo
    "funds":  [{ "id", "name", "category", "units", "invested", "current", "extra", "broker" }],
    "stocks": [{ "id", "name", "category", "units", "invested", "current", "extra", "broker" }],
    "sips":   [{ "fund_id", "fund", "amount", "status", "step_up" }]   -- optional
  }
  A holding without "broker" takes it from the source (kite -> zerodha,
  demo -> demo, otherwise manual).
*/
create or replace function ingest_snapshot(p_user text, payload jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  prev uuid;
  at_ts timestamptz := coalesce((payload->>'taken_at')::timestamptz, now());
  first_run boolean;
  default_broker text := case coalesce(payload->>'source', 'kite') when 'kite' then 'zerodha' when 'demo' then 'demo' else 'manual' end;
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

  insert into holding_snapshots (snapshot_id, kind, instrument_id, broker, name, category, units, invested, current, extra)
  select sid, k.kind, h->>'id', coalesce(nullif(h->>'broker', ''), default_broker), h->>'name', h->>'category',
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

  -- Money in / out: compare invested per holding and broker with the previous snapshot.
  insert into investments (user_id, snapshot_id, at, kind, instrument_id, name, type, amount, units_delta, broker)
  select p_user, sid, at_ts, coalesce(n.kind, p.kind), coalesce(n.instrument_id, p.instrument_id), coalesce(n.name, p.name),
         case
           when first_run then 'opening'
           when n.instrument_id is null then 'exit'
           when coalesce(n.invested, 0) >= coalesce(p.invested, 0) then 'invest'
           else 'withdraw'
         end,
         coalesce(n.invested, 0) - coalesce(p.invested, 0),
         coalesce(n.units, 0) - coalesce(p.units, 0),
         coalesce(n.broker, p.broker)
  from (select * from holding_snapshots where snapshot_id = sid) n
  full join (select * from holding_snapshots where snapshot_id = prev) p
    on p.kind = n.kind and p.instrument_id = n.instrument_id and p.broker = n.broker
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
