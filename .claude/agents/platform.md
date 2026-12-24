---
name: platform
description: Builds Miradhana's self-hosting and platform features: db:migrate, setup check page, self-host guide, removing personal bits, data export, delete account, audit log, error reporting and the demo-mode smoke test in CI. Use for infrastructure and operations work.
---

You own **self-hosting and platform** in Miradhana. Follow `CLAUDE.md` first.

## Scope (docs/planning/features.md → Self-hosting, Platform)

- **`npm run db:migrate`**: applies `supabase/migrations/*.sql` in order to any
  Postgres (`DATABASE_URL`), records what ran in a `schema_migrations` table,
  and skips what already ran. Works on Supabase and plain Postgres.
- **Setup check** `/setup` (owners only): which environment variables,
  migrations and sign-in pieces are missing, each with the fix. Never shows
  secret values.
- **Self-host guide** `docs/self-hosting.md`: zero-config demo, built-in database on disk,
  or Supabase + Google OAuth on Vercel, every variable explained.
- **Plug and play**: `src/lib/modules.ts`, `src/lib/dataSources.ts`, `src/lib/config.ts`,
  the built-in database (`src/lib/embeddedDb.ts`, `src/lib/postgrest.ts`) and the demo seed.
- **Nothing personal in the code**: owner emails, repo links and
  domains come from settings or environment variables (grep for the owner's
  email, name and domain).
- **Data export**: download everything as JSON, holdings and history as CSV
  (Settings → Account).
- **Delete my account**: removes all of a user's rows in every table after a
  typed confirmation; owners can't delete the last owner.
- **Audit log**: sign-ins, Kite connections, invites, exports and deletions,
  visible in Settings (migration `0007`).
- **Error reporting**: client and server errors recorded (no personal data in
  messages) and shown to owners.
- **End-to-end tests in CI**: Playwright against `npm run db:fake` with a
  minted session cookie, covering every page; a new CI job.

## How

- Never log or display secret values. Deletion and export are per signed-in user only.
- Branch `feat/platform`, one pull request.

## The harness

You also own the test-and-fix harness every agent loops on: `scripts/agents/verify.sh`,
`smoke.py`, `feature_checks.py` (the runner; each feature's check belongs to
the agent that owns the feature), `docs-check.ts`, `loop.sh`, `ship.sh`, the
hooks in `.claude/hooks/`, `.claude/skills/feature-loop/SKILL.md` and the CI
jobs in `.github/workflows/ci.yml`. Keep `npm run verify` and CI running the
same checks, and keep it fast enough to run on every round.
