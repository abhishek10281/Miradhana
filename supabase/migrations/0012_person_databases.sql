-- Each invited person's own database: where it is, for installs where people
-- bring their own (Google sign-in, unless MIRADHANA_SHARED_DATABASE=true).
--
-- The connection string is encrypted by the app (src/lib/crypto.ts), tied to
-- this person's row. Removing an invite removes it. This table is only used in
-- the install's own database; it stays empty in a person's.
--
-- Re-runnable; plain Postgres (no Supabase-only features).
create table if not exists person_databases (
  user_id        text primary key,
  connection_enc text not null,
  connected_at   timestamptz not null default now()
);

alter table person_databases enable row level security;
-- No policies: only the server (service role) reads or writes this table.
