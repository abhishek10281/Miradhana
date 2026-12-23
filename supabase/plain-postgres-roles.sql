-- Plain Postgres (not Supabase): create the role names the migrations mention,
-- so they run unchanged. Supabase already has these.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    begin
      create role service_role nologin bypassrls;
    exception when insufficient_privilege then
      -- Managed Postgres (Neon, RDS) doesn't let its owner grant bypassrls. Miradhana signs in as the tables' owner, so it isn't needed.
      create role service_role nologin;
    end;
  end if;
end $$;
