# 0009. Public fund data in its own Postgres database

- Status: Proposed (extends 0001)
- Date: 2026-12-16

## Context

The owner wants the whole Indian mutual fund universe with daily NAVs in
Miradhana's own Postgres. That is about 38 million NAV rows since April 2006
(38,627 schemes), which at 67–75 bytes a row with its primary key (measured on a
32-bit build, adjusted for 64-bit) is about 2.5–2.9 GB, growing by roughly 0.15–0.25 GB a year, plus metadata and
holdings: about 4 GB in year one. Supabase Free allows 500 MB a project.
Miradhana reads Supabase through `supabase-js` with the service role key (21
files), so any non-Supabase host needs a plain Postgres driver. Figures and
sources: [roadmap, Scaling first](../planning/roadmap.md#scaling-first).

## Decision

- Keep personal data in the existing Supabase project, unchanged (0001 holds).
- Put public fund data (schemes, NAVs, metadata, holdings, metrics, job logs)
  in a separate Postgres 16 database reached only from the server through a
  new module, `src/lib/fundDb.ts` (the `postgres` driver), with
  `FUND_DATABASE_URL` (writer, jobs) and `FUND_DATABASE_READ_URL` (read-only,
  app and optimizer). Its migrations live in `db/fund-migrations/` and run
  with `npm run db:migrate -- --database fund`.
- Host it on an Oracle Cloud Always Free VM (200 GB block storage, free), with
  a nightly `pg_dump` and a Parquet archive in Cloudflare R2 (free tier).
- Fallback without code changes: Neon Launch (usage-billed, about $4–7 a
  month estimated), or Supabase Pro ($25 a month, 8 GB) if the owner wants one
  managed database for everything.

## Alternatives considered

- Supabase Pro for everything now: simplest, backups included, but $25 a month
  from day one.
- Neon Free: 1 GB per project; the data doesn't fit.
- Only recent years in Postgres, older history as Parquet: three years is
  still ~0.7 GB, and the owner chose the whole universe.
- Cloudflare D1 or Turso: SQLite, a second SQL dialect, and write or size
  limits on the free tiers.

## Consequences

- Personal and public data are separated: the VM holds nothing personal, so a
  compromise of it exposes no user data.
- Joins between holdings and fund data happen in application code (small
  sets: a user's funds).
- Someone has to patch and watch the VM; Oracle may reclaim an idle Always
  Free VM or suspend an idle account. Backups to R2 and the Neon fallback
  limit the damage.
- CI applies two migration folders; `db:fake` gets a small fund fixture.
