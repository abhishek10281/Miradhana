-- Platform: audit log, error reports and the migrations ledger.
-- Re-runnable, and runs on plain Postgres as well as Supabase.

-- What `npm run db:migrate` has applied. The script also creates this table
-- before it runs anything, so it exists even on a brand new database; it is
-- here too so databases set up by hand in the SQL editor get it.
create table if not exists schema_migrations (
  filename   text primary key,               -- e.g. '0007_platform.sql'
  checksum   text,                           -- sha256 of the file when it ran; null when marked by hand
  applied_at timestamptz not null default now()
);

-- Who did what, for Settings -> Activity. `actor` is the signed-in email
-- (lower case). Details never hold secrets or tokens: only small labels such
-- as which Kite route or which export format.
create table if not exists audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  text not null,
  action text not null check (action in (
    'sign_in', 'kite_connected', 'kite_disconnected', 'member_invited',
    'member_removed', 'data_exported', 'account_deleted'
  )),
  target text,                               -- e.g. the invited email, or 'mcp' / 'app' for Kite
  detail jsonb
);
create index if not exists audit_log_actor_at on audit_log (actor, at desc);
create index if not exists audit_log_at on audit_log (at desc);

-- Errors from the browser (error boundaries, window errors) and from server
-- routes. No user id is stored, and messages are scrubbed of email
-- addresses, long numbers and tokens before they are saved.
create table if not exists error_reports (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  source  text not null check (source in ('client', 'server')),
  kind    text not null,                     -- boundary / window / promise / route
  message text not null,
  path    text,                              -- page or API path, without the query string
  digest  text                               -- Next.js error digest, to match server logs
);
create index if not exists error_reports_at on error_reports (at desc);

alter table schema_migrations enable row level security;
alter table audit_log enable row level security;
alter table error_reports enable row level security;
-- No policies: only the server (service role) reads or writes these tables.
