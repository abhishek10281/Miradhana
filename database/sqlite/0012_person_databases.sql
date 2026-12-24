-- Each invited person's own database: see supabase/migrations/0012_person_databases.sql.
create table if not exists person_databases (
  user_id text not null primary key,
  connection_enc text not null,
  connected_at time_text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
