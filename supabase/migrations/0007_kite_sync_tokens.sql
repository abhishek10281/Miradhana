-- Kite sync token: a personal token the kite-sync agent (or any script the
-- owner runs) sends in the Authorization header to POST /api/portfolio/ingest
-- with holdings it pulled from Kite. Miradhana saves a snapshot only when
-- something changed since the last one.
--
-- One token per person. Only a SHA-256 hash is stored. Creating a new token
-- replaces the old one; deleting the row revokes it. last_used_at is written
-- only when an ingest saved something. Re-runnable; plain Postgres.
create table if not exists kite_sync_tokens (
  user_id      text primary key,
  token_hash   text not null unique,
  token_hint   text not null,            -- last 4 characters, to tell tokens apart
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

alter table kite_sync_tokens enable row level security;
-- No policies: only the server (service role) reads or writes this table.
