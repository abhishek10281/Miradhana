-- Each invited person's own database: see supabase/migrations/0012_person_databases.sql.
create table if not exists person_databases (
  user_id varchar(254) primary key,
  connection_enc text not null,
  connected_at datetime(6) not null default current_timestamp(6)
) engine = InnoDB default character set utf8mb4 collate utf8mb4_bin;
