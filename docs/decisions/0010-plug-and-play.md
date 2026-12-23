# 0010. Plug and play: modules, data sources and a built-in database

- Status: Accepted
- Date: 2026-12-18

## Context

Miradhana should work for anyone: clone, `npm install && npm run dev`, see a
working app, then switch on only what they need. Before, the app needed a
Supabase project, a Google OAuth client and owner emails before it would serve
a single page (503 otherwise), and every portfolio number came from Zerodha
Kite. Which sections someone saw came from a `menu_items` table.

## Decision

- **Configuration from environment variables only** (`src/lib/config.ts`),
  so the middleware can read it without a database. Every variable is optional.
- **Modules** (`src/lib/modules.ts`): Overview, Plan, Insights, Budget, Tax,
  Stocks, History, each with its route and API prefixes. `MIRADHANA_MODULES`
  picks them for the install and the middleware enforces it; people can hide
  modules from their own menu (a synced setting). `menu_items` is gone.
- **Data sources** (`src/lib/dataSources.ts`): demo, manual (CSV and imports),
  Kite with your own app, Kite quick connect. `MIRADHANA_DATA_SOURCES`, default
  `demo,manual` (since 23 Dec 2026 also `kite-mcp,groww-mcp`, see
  [0015](0015-sign-in-brokers-on-by-default.md)). Nothing requires Kite.
- **Built-in database**: when Supabase isn't set, PGlite runs in the server
  process and a small PostgREST translator (`src/lib/postgrest.ts`) answers
  supabase-js, so every data-access module works unchanged. In memory by
  default, on disk with `MIRADHANA_DATA_DIR`. The demo seed loads on first start.
- **Access modes**: `open` (one local user, no sign-in) when sign-in isn't
  configured; `google` when it is; `locked` (503) for Supabase without sign-in
  unless `MIRADHANA_ALLOW_OPEN=true`, so a shared database is never opened by
  accident.

## Alternatives considered

- A settings screen as the only switch: needs a database before anything
  works, and the middleware couldn't read it cheaply. Per-person hiding lives
  in Settings; the install's choice stays in the environment.
- SQLite for the built-in database: every query is written for Postgres
  (migrations, `ingest_snapshot()`, upserts); PGlite runs the same SQL.
- A separate demo-mode code path with fixtures in the browser: two sources of
  truth. The demo goes through the real routes and database instead.

## Consequences

- A fresh clone works with no accounts; the README's "Plug in what you need"
  tables are the switchboard.
- On serverless hosts the built-in database is per instance and not durable:
  deployments that keep data use Supabase.
- The PostgREST translator covers only what the app uses; a new query shape
  needs a case there (tested in `scripts/test-demo-seed.ts`).
- Open mode trusts the network: documented, and the setup check says so.
