-- Settings: the audit log also records changes to where data is kept and how
-- it is encrypted. Never holds the connection itself, only the host's name.
--
-- audit_log: 'database_connected', 'database_disconnected' and
-- 'secrets_encrypted_again' events.
--
-- Re-runnable; plain Postgres (no Supabase-only features).

alter table audit_log drop constraint if exists audit_log_action_check;
alter table audit_log add constraint audit_log_action_check check (action in (
  'sign_in', 'kite_connected', 'kite_disconnected', 'member_invited',
  'member_removed', 'data_exported', 'account_deleted',
  'broker_connected', 'broker_disconnected',
  'database_connected', 'database_disconnected', 'secrets_encrypted_again'
));
