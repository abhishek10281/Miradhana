# Miradhana architecture

Living document. Update it in the same pull request as any change to how Miradhana
is wired: a new service, data store, sign-in route, API route group, or a change
to the release flow. Record the reasoning behind bigger choices as an
[architecture decision](../decisions/README.md).

This document says how things are wired. Why they are designed that way, what
happens when they fail and the known limits are in the [system design](system-design.md).

Diagrams are [Mermaid](https://mermaid.js.org); GitHub renders them inline.

- [1. System overview](#1-system-overview)
- [2. Sign-in and access](#2-sign-in-and-access)
- [3. Connecting Kite](#3-connecting-kite)
- [4. Loading the portfolio](#4-loading-the-portfolio)
- [4b. Finance insights](#4b-finance-insights)
- [4c. Modules, data sources and the built-in database](#4c-modules-data-sources-and-the-built-in-database)
- [4d. SIP history by financial year](#4d-sip-history-by-financial-year)
- [4e. SWP and STP plans, recorded from Coin](#4e-swp-and-stp-plans-recorded-from-coin)
- [4f. Stock tradebook: lots, realised gains and tax](#4f-stock-tradebook-lots-realised-gains-and-tax)
- [4g. Platform: migrations, setup check, audit log, errors, account data](#4g-platform-migrations-setup-check-audit-log-errors-account-data)
- [4i. Monthly budget](#4i-monthly-budget)
- [4j. Fund NAV data from mfapi.in](#4j-fund-nav-data-from-mfapiin)
- [4k. Brokers: one portfolio from several](#4k-brokers-one-portfolio-from-several)
- [4l. Ask: questions answered from your own data](#4l-ask-questions-answered-from-your-own-data)
- [5. Settings sync](#5-settings-sync)
- [6. Data model](#6-data-model)
- [7. Security](#7-security)
- [8. Delivery workflow](#8-delivery-workflow)
- [9. Code map](#9-code-map)

## 1. System overview

```mermaid
flowchart LR
  user([Browser / phone home-screen app])
  agent([Kite sync agent or script<br/>Bearer sync token])

  subgraph next["Next.js 15 (App Router) · Vercel or any Node host"]
    mw["middleware.ts<br/>access mode + module / data-source gate"]
    pages["Pages (one per enabled module)<br/>Overview · Plan · Insights · Budget · Tax · Stocks · History · Ask<br/>Settings · Setup (owners)"]
    api["API routes<br/>/api/me · /api/portfolio(/import, /ingest) · /api/state · /api/members<br/>/api/kite/* · /api/kite-mcp/* · /api/brokers/*<br/>/api/finance/* · /api/budget/* · /api/stocks/* · /api/ask<br/>/api/settings/* · /api/setup · /api/account · /api/audit · /api/errors"]
    embedded[("Built-in Postgres<br/>PGlite, in memory or MIRADHANA_DATA_DIR<br/>(when no other database is set)")]
  end

  google["Google OAuth<br/>(Auth.js v5, optional)"]
  db[("Supabase Postgres<br/>service role, server-only<br/>(optional)")]
  kc["Kite Connect API<br/>api.kite.trade<br/>(user's own app, optional)"]
  own[("Your own SQL database<br/>by connection string<br/>(optional)")]
  mcp["Kite MCP<br/>mcp.kite.trade<br/>(quick connect, optional)"]
  brokers["INDmoney, Upstox, FYERS, Dhan MCP<br/>(read tools only, optional)"]
  ollama["Ollama<br/>same machine or private network<br/>(typed questions in Ask, optional)"]
  mfapi["mfapi.in<br/>public NAV history<br/>(no key, cached a day)"]

  user -->|HTTPS| mw --> pages
  agent -->|ingest| mw
  mw --> api
  pages -. fetch .-> api
  mw <-->|sign in| google
  api --> db
  api --> embedded
  api --> own
  api -->|holdings, MF, SIPs, MF orders| kc
  api -->|holdings, MF| mcp
  api -->|holdings| brokers
  api -->|question and figures| ollama
  api -->|fund NAVs| mfapi
```

- One Next.js app serves the pages and the API; there is no separate
  backend ([decision 0007](../decisions/0007-next-js-only.md)).
- Every outside piece is optional. With no environment variables the app runs
  on the built-in database with demo data and no sign-in ([section 4c](#4c-modules-data-sources-and-the-built-in-database)).
- The browser never talks to the database, a broker, Ollama or mfapi.in directly. Every call goes through
  an API route that resolves the user first.
- The database is used as plain Postgres through supabase-js with the service
  role key, from the server only. Row-level security is on with no policies, so the anon key can
  read nothing. The built-in database answers the same supabase-js calls.

## 2. Sign-in and access

`src/lib/config.ts` picks one of three access modes from the environment:

| Mode | When | Who gets in |
| --- | --- | --- |
| `open` | none of sign-in's Google or owner settings set, built-in database (or `MIRADHANA_ALLOW_OPEN=true`) | everyone who can reach the server, as the one local user `you@example.com` (an owner) |
| `google` | `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` and `MIRADHANA_OWNER_EMAILS` all set | owners and invited members only |
| `locked` | sign-in half set up (`src/lib/signIn.ts`), or Supabase or your own database set with no sign-in | nobody: every request answers 503 naming the settings still needed, so an install is never opened by mistake |

**The demo on the same address** ([decision 0017](../decisions/0017-demo-route.md)).
There are three starting points ([decision 0021](../decisions/0021-three-addresses.md)):

| Address | What opens |
| --- | --- |
| `/` | The landing page, for everyone. It is public and calls no API. `/welcome` leads here |
| `/overview`, `/plan`, ... | The app, for someone signed in, or on a private install with no sign-in. A signed-out visitor is sent to the landing page, which remembers the page they asked for |
| `/demo/overview`, `/demo/plan`, ... | The demo, while the `demo` source is on. `/demo` leads to its first page. On the public demo (`MIRADHANA_DATA_SOURCES=demo`, no sign-in) the plain addresses lead here too |

The demo has no pages of its own: middleware serves `/demo/plan` with the page at
`/plan`. Inside the app `useAppPath` gives a page's plain address, and `AppLink`
and `useAppHref` (`src/lib/useAppPath.ts`) keep links under `/demo` for a demo visitor.

In `google` mode with the `demo` source on, a page under `/demo` opens as the made-up
`demo@example.com` and sets a cookie, so that the page's requests to `/api` are answered
with the demo as well. The cookie opens no page by itself. `src/middleware.ts` alone decides who is a
demo visitor (no session, and a demo page or the cookie), marks their requests with a header it
strips from everyone else's, and refuses anything that would save.
`requireUser` then answers with the demo person, and `src/lib/db.ts` sends
their queries to a separate in-memory database, never to the install's own. A
session always wins over the cookie.

In `google` mode Miradhana is invite-only. Owners come from `MIRADHANA_OWNER_EMAILS`; everyone else
must be in the `members` table (managed in Settings → Account → People). The middleware
only reads the session (it never imports the database, `src/auth.config.ts`);
`requireUser` in each API route re-checks the invite. Only opening a
page renews the session; answers to data requests never carry the cookie, so one
still on its way can't undo a sign-out.

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant M as middleware.ts
  participant A as Auth.js (Google)
  participant G as Google
  participant DB as Supabase

  U->>M: GET /any-page
  M->>M: read session cookie (JWT)
  alt no session
    M-->>U: redirect /?callbackUrl=…
    U->>A: "Sign in with Google" (server action, Google opens in a pop-up)
    A->>G: OAuth
    G-->>A: verified email
    A->>DB: isAllowed(email)? owner env or members row (cached 60 s)
    alt not invited
      A-->>U: /signin/done?error=AccessDenied closes the pop-up, reason on the landing page
    else invited
      A-->>U: session cookie, /signin/done closes the pop-up, callbackUrl opens
    end
  else session present
    M-->>U: page (or 401 JSON for /api/*)
    Note over M,DB: API routes re-check isAllowed(email) in requireUser (cached 60 s)
  end
```

The exceptions are `POST /api/portfolio/ingest` and `POST /api/finance/coin-ingest`:
middleware lets them through without a session and the routes check the Kite
sync token instead.

Each user's data is keyed by `user_id` = their lower-cased Google email. When a
different person signs in on the same browser, `StateSync` wipes the local copy
before loading theirs.

## 3. Connecting Kite

Two routes into Zerodha. A user can use either or both; when both are logged
in, the user's own app wins because it also returns SIPs.

| | Quick connect (Kite MCP) | Own Kite Connect app |
| --- | --- | --- |
| Setup | none, one click | create a free Personal app, paste API key and secret |
| Sign-in | OAuth 2.1 on `mcp.kite.trade` (dynamic client registration + PKCE) | Kite Connect login, `request_token` → access token |
| Data | mutual funds, demat holdings, profile | mutual funds, demat holdings, **SIPs** |
| Stored | encrypted OAuth access token (`kite_mcp_connections`) | API key, encrypted secret and access token (`kite_connections`) |
| Expires | 6 AM IST (or the token's own expiry, whichever is first) | 6 AM IST |

### 3a. Quick connect (no API keys)

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant C as Miradhana /api/kite-mcp
  participant DB as Supabase
  participant K as mcp.kite.trade

  U->>C: GET /login?next=/
  C->>DB: client id for this redirect URL?
  opt first time on this domain
    C->>K: POST /register (public client, redirect …/api/kite-mcp/callback)
    K-->>C: client_id
    C->>DB: save kite_mcp_clients
  end
  C->>C: state + PKCE verifier (encrypted httpOnly cookies, 10 min)
  C-->>U: redirect /authorize?client_id&code_challenge&resource=…/mcp
  U->>K: sign in on Zerodha's Kite page
  K-->>U: redirect /api/kite-mcp/callback?code&state
  U->>C: callback
  C->>C: check state, decrypt verifier
  C->>K: POST /token (code + verifier)
  K-->>C: access_token (+ expires_in)
  C->>DB: save encrypted token, expiry = min(expires_in, next 6 AM IST)
  C->>K: MCP initialize → portfolio(profile)
  C->>DB: save Zerodha ID and name
  C-->>U: redirect next?kite=connected
```

MCP is spoken by hand in `src/lib/kiteMcp.ts`: JSON-RPC over streamable HTTP
(`initialize`, `notifications/initialized`, `tools/call`, then `DELETE` to close),
reading replies as JSON or server-sent events. Miradhana only calls the read tools
`portfolio` (profile, holdings) and `mutual_funds` (holdings), never order tools.

### 3b. Own Kite Connect app

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant C as Miradhana /api/kite
  participant DB as Supabase
  participant Z as kite.zerodha.com / api.kite.trade

  U->>C: POST /keys (API key + secret, once)
  C->>DB: save key, AES-256-GCM encrypted secret
  U->>C: GET /login?next=/
  C-->>U: redirect Kite login (state in redirect_params, cookie)
  U->>Z: sign in
  Z-->>U: redirect /api/kite/callback?request_token&state
  U->>C: callback
  C->>Z: POST /session/token (checksum = sha256(key + request_token + secret))
  Z-->>C: access_token, user_id
  C->>DB: save encrypted token, expiry next 6 AM IST
  C-->>U: redirect next?kite=connected
```

## 4. Loading the portfolio

`PortfolioLoader` calls `/api/portfolio` when the app opens and again when the
tab regains focus after a minute. "Refetch from Kite" calls it on demand.

```mermaid
flowchart TD
  start([GET /api/portfolio]) --> app{Own Kite app<br/>token valid?}
  app -- yes --> fa[Kite Connect:<br/>MF holdings, SIPs, demat holdings]
  fa -- ok --> snapA[maybeSnapshot with SIPs] --> liveA([live · via app])
  fa -- token rejected --> clearA[clear app token] --> mcpq
  fa -- other error --> mcpq
  app -- no --> mcpq{Quick connect<br/>token valid?}
  mcpq -- yes --> fm[Kite MCP:<br/>profile, MF holdings, demat holdings]
  fm -- ok --> snapM[maybeSnapshot without SIPs] --> sips[SIPs from sips table] --> liveM([live · via mcp])
  fm -- sign-in expired --> clearM[clear MCP token] --> saved
  fm -- other error --> saved
  mcpq -- no --> saved[last snapshot + known SIPs] --> out([saved · kite = expired / no-keys / error])
```

`maybeSnapshot` writes only when something changed since the last saved
snapshot (`src/lib/snapshotChanges.ts`): a holding added or removed, units or
money invested changed, a SIP's amount, status or step-up changed, or (at most
once per India day) the market value moved. Otherwise a fetch writes nothing,
including the "last change saved" time in Settings, and fund orders are written
only when new or changed. When it does write, it calls the SQL function
`ingest_snapshot`, which diffs against the previous snapshot and records:

- `investments`: opening balance, money invested, withdrawn, fund exits
- `sip_events`: started, amount changed, paused, resumed, stopped, step-up on/off

A read of the saved portfolio that fails is an error (`PortfolioUnreadable` in
`src/lib/portfolioDb.ts`), never "nothing saved": the route answers 503, the page
offers Try again, and a sync saves nothing, or the brokers it couldn't look up
would be recorded as sold.

Quick-connect snapshots leave the SIP list out, so `ingest_snapshot` doesn't
mistake "no SIP data" for "every SIP was cancelled".

**Kite sync without the browser.** The `finance-kite-sync` agent (or any
script) pulls holdings from Kite and sends them, as Kite returned them, to
`POST /api/portfolio/ingest` with a personal Kite sync token (Settings → Brokers →
Kite sync token; only its SHA-256 hash is stored in `kite_sync_tokens`, migration
0007). The route checks the token and the invite, then runs
the same `maybeSnapshot`, so it too writes only when something changed. Kite
data is never written to files.

```mermaid
sequenceDiagram
  participant A as kite-sync agent
  participant K as Kite MCP (read-only)
  participant C as POST /api/portfolio/ingest
  participant D as Postgres
  A->>K: MF holdings, demat holdings
  K-->>A: holdings (kept in memory only)
  A->>C: Authorization: Bearer <Kite sync token><br/>{ fundHoldings, stockHoldings }
  C->>D: token hash lookup, invite and Finance access
  C->>D: last snapshot, its holdings, saved SIPs
  alt something changed
    C->>D: ingest_snapshot(...)
    C-->>A: { saved: true, reasons }
  else nothing changed
    C-->>A: { saved: false } (no write)
  end
```

## 4b. Finance insights

Insights, Net worth, Spending and saved scenarios. Every number is
available two ways from the same code:

```mermaid
flowchart LR
  subgraph db["Supabase"]
    snap[snapshots + holding_snapshots]
    inv[investments]
    sips[sips]
    st[app_state<br/>targetSplit · fire · bookedGains<br/>assets · spending · scenarios]
  end
  lib["src/lib/insights.ts<br/>xirr · drift · fireYear · taxView<br/>sipChecks · netWorth · importStatement<br/>(pure, unit-tested)"]
  fdb["src/lib/financeDb.ts<br/>+ returnsDb.ts"]
  api["/api/finance/insights · networth<br/>spending · scenarios · returns"]
  ui["Finance pages<br/>(instant recalculation while editing)"]
  snap & inv & sips & st --> fdb --> lib
  fdb --> api
  api -->|returns, SIP checks| ui
  st -->|via /api/state| ui
  ui --> lib
```

- **Returns since tracking**: Kite doesn't share purchase dates from before
  Miradhana started, so each holding's value in the first snapshot counts as money
  put in that day. Later money in is the rise in invested amount; money out is
  units sold × the last value per unit Miradhana saw. XIRR is shown after 90 days.
- **Spending import**: the CSV is parsed in the browser; only monthly totals per
  category are stored.
- **Tax rules** (FY 2026-27) are constants in `TAX` in `insights.ts`; review
  after each Union Budget.

## 4c. Modules, data sources and the built-in database

**Modules.** `src/lib/modules.ts` lists every module: key, label, route,
description, what it needs and the API prefixes it owns. `MIRADHANA_MODULES`
picks the ones on for the install (default: all). Each person can also hide
modules from their own menu (`hiddenModules`, a synced setting); hiding is
cosmetic, the install's choice is enforced.

**Data sources.** `src/lib/dataSources.ts` lists `demo`, `manual`, `kite`,
`kite-mcp`, `indmoney-mcp`, `upstox-mcp`, `fyers-mcp` and `dhan-mcp`; `MIRADHANA_DATA_SOURCES` picks them (default
`demo,manual,kite-mcp,indmoney-mcp,upstox-mcp,fyers-mcp,dhan-mcp`, [decision 0015](../decisions/0015-sign-in-brokers-on-by-default.md)).

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant M as middleware.ts
  participant C as config.ts (env)
  participant P as Page / API route
  U->>M: GET /stocks (or /api/kite/login)
  M->>C: enabledModules(), enabledDataSources()
  alt module and source on
    M->>P: continue
    P-->>U: page / data
  else off for this install
    M-->>U: redirect to the first enabled module (pages) · 404 (API)
  end
  Note over U,C: /api/me returns the same lists; Nav draws the enabled modules minus the person's hidden ones
```

**Built-in database.** When `SUPABASE_URL` isn't set, `src/lib/db.ts` gives
supabase-js a custom `fetch` that never leaves the process: `src/lib/postgrest.ts`
answers the PostgREST subset the app uses (select with filters, order, limit,
insert, upsert, update, delete, rpc) by turning it into SQL on PGlite
(`src/lib/embeddedDb.ts`, a server-only singleton). On first use it applies
the migrations it has no record of and, when the `demo` source is on and
the local user has no snapshots, loads `demoSeedSql()` from `src/lib/demoSeed.ts`
(dates relative to today). With the `demo` source off it runs
`dropDemoHoldings()` instead, so a database kept on disk loses the demo's
made-up stocks and funds. `MIRADHANA_DATA_DIR` keeps the database on disk;
otherwise it lives in memory. `/demo` uses a second one, always in memory.
`npm run db:fake` serves the same thing over HTTP
on port 54321 for testing the Supabase path.

**Your own database.** With `MIRADHANA_DATABASE_URL`, or a connection saved in
Settings → Database, the same `fetch` goes to `src/lib/ownDatabase.ts`, which
opens the engine the address names: Postgres (`src/lib/postgresDb.ts`, the same
translator over postgres.js), MySQL and MariaDB (`src/lib/mysqlDb.ts`) or a SQLite
file (`src/lib/sqliteDb.ts`, one file in `MIRADHANA_SQLITE_DIR`). Those share one
translator, `src/lib/tableRest.ts`, and each brings the few words that differ.
They have their own table files in `database/<kind>/`, applied by
`src/lib/tableMigrations.ts`, and no `ingest_snapshot` function or history
trigger: `src/lib/snapshotWrites.ts` and the translator do those steps in one
transaction
([decision 0019](../decisions/0019-own-sql-per-database.md)). `db()` picks per request, so a change in
Settings applies without a restart. The environment always wins. The saved
connection is one encrypted file outside the database (`src/lib/databaseFile.ts`);
an install whose file can't be opened reports that and never falls back to
another database ([decision 0018](../decisions/0018-database-in-settings.md)).

```mermaid
flowchart LR
  form["Settings → Database<br/>(owner)"] --> guard["same page, rate limit,<br/>address check"]
  guard --> test["sign in over checked TLS,<br/>tables up to date?"]
  test --> seal["encrypt with a new data key"]
  master["master key<br/>(environment)"] --> seal
  seal --> file["database.sealed<br/>(MIRADHANA_SECRETS_DIR)"]
```

**Each invited person's own database** ([decision 0020](../decisions/0020-personal-databases.md)).
In `google` mode invited people connect their own Postgres, MySQL or MariaDB; owners use the install's.
The middleware sets `x-miradhana-person` from the session and strips it from
whatever a browser sends. `db()` sends queries for the service's own tables
(`src/lib/personTables.ts`) to the install's database and everything else to the
person's (`src/lib/personDatabase.ts`), or refuses. Work without a session, such as a sync
token, names its person with `asPerson` (`src/lib/requestPerson.ts`).
`MIRADHANA_SHARED_DATABASE=true` turns this off.

```mermaid
flowchart LR
  request["signed-in request"] --> mark["middleware.ts<br/>email from the session"]
  mark --> choose{"db(): whose table?"}
  choose -- "invites, connections,<br/>activity, errors" --> install[("install's database")]
  choose -- "an owner's data" --> install
  choose -- "an invited person's data" --> lookup["their connection string,<br/>decrypted"]
  lookup --> theirs[("their own database")]
  lookup -- "none, or no answer" --> refused["refused, with the reason"]
```

**Manual import.** `POST /api/portfolio/import` takes a holdings CSV
(`src/lib/holdingsCsv.ts`) and saves it as a snapshot from source `manual`
through the same `maybeSnapshot` as a Kite read, so history, returns and
missed-SIP checks work the same.

## 4d. SIP history by financial year

History → SIPs by financial year shows every fund × month for an
Indian financial year (April to March), with missed instalments flagged.

```mermaid
flowchart LR
  kite["Kite Connect<br/>GET /mf/orders<br/>(last 7 days only)"]
  csv["Console tradebook CSV<br/>(any past year)"]
  port["/api/portfolio<br/>(each sync)"]
  imp["/api/finance/sip-history/import"]
  mo[(mf_orders<br/>one row per order)]
  inv[(investments<br/>money-in log)]
  api["/api/finance/sip-history?fy="]
  lib["src/lib/sipHistory.ts<br/>sipYear · parseTradebook<br/>(pure, unit-tested)"]
  ui[SipHistory grid]
  kite --> port --> mo
  csv -->|parsed in the browser| imp --> mo
  mo & inv --> api --> lib --> ui
  mo --> lots["/api/finance/lots<br/>(every order, guessed debit day)"] --> plan["src/lib/planning.ts<br/>sipCalendar · buildLots · sellCheck<br/>(pure, unit-tested)"] --> tools["Insights: SIP calendar,<br/>Before you sell"]
```

- **Why two sources**: Kite only returns fund orders from the last 7 days and
  its SIP list only has counters, so Miradhana saves each order it sees on every
  sync with the person's own Kite app, and past years come from the Console
  tradebook. Quick connect (Kite MCP) has no order history.
- **No double counting**: orders are keyed by Zerodha's order id, and imports
  never overwrite an order Miradhana already has. Kite's order API and Console's
  tradebook give the same order different ids, so an order is also matched on
  fund, day, buy or sell, and units (`orderIdentity` in `src/lib/sipHistory.ts`):
  an import skips orders already saved from Kite, and every read counts such a
  pair once, keeping the Kite copy (it knows whether the order was a SIP).
- **Fallback**: for months with no orders, the money-in log from snapshots
  fills the amount per fund (shown in italics, amount only).
- A fund counts as a SIP if Kite marked the order as one or it was bought in
  3 or more months of the year; a SIP month with no purchase is "missed" (up
  to last month).
- **Same orders, planning tools**: `/api/finance/lots` returns every saved
  order. The browser builds purchase lots (oldest sold first, matched to the
  units held) for the ELSS lock-in and exit-load check, and takes each SIP's
  debit day from its first order unless the person set one. Debit days and
  exit-load rules are synced settings (`sipDebitDays`, `exitLoads` in
  `SYNC_KEYS`); no new table.

## 4e. SWP and STP plans, recorded from Coin

Insights → Withdrawals and transfers (SWP/STP). Plans live in
`mf_plans`; the redemptions and switches that carry them out live in
`mf_plan_transactions` (both migration 0009). Everything that turns them into
numbers is pure (`src/lib/mfWithdrawals.ts`, tested in
`scripts/test-mf-withdrawals.ts`) and runs in the browser with the same
purchase lots as Before you sell (`buildLots` in `src/lib/planning.ts`, from
`/api/finance/lots`).

```mermaid
flowchart LR
  coin["Zerodha Coin<br/>Mutual funds → Orders<br/>(owner's browser)"]
  claude["Claude session<br/>(reads the page, read-only)"]
  ingest["POST /api/finance/coin-ingest<br/>(Kite sync token)"]
  form["Add a transaction ·<br/>Paste a table"]
  manual["POST /api/finance/plan-transactions<br/>(session)"]
  plansApi["/api/finance/mf-plans<br/>GET · POST · DELETE"]
  plans[(mf_plans)]
  txns[(mf_plan_transactions<br/>one row per order and leg)]
  lots["/api/finance/lots<br/>(mf_orders)"]
  lib["src/lib/mfWithdrawals.ts<br/>upcomingInstalments · monthsFundLasts<br/>planSchedule · planTax"]
  ui["Insights: Withdrawals and transfers<br/>History: Redemptions and switches"]
  coin --> claude --> ingest --> txns
  form --> manual --> txns
  plansApi <--> plans
  txns --> plansApi
  plansApi & lots --> lib --> ui
```

```mermaid
sequenceDiagram
  participant O as Owner
  participant B as Coin in the owner's browser
  participant A as Claude session
  participant C as POST /api/finance/coin-ingest
  participant D as Postgres
  O->>B: opens Coin → Mutual funds → Orders (date range)
  O->>A: "record my SWP/STP orders", with the Kite sync token
  A->>B: reads the order table (read-only, no clicks that change anything)
  B-->>A: rows (kept in memory only, never in files)
  A->>C: Authorization: Bearer <Kite sync token><br/>{ transactions: [...] }
  C->>D: token hash lookup, invite and Finance access
  C->>C: parseTransactions: keep redemptions and switch legs,<br/>skip purchases and failed orders
  C->>D: plans (tie each row to its one matching plan)<br/>saved rows with the same order ids
  alt new or changed rows
    C->>D: upsert on (user_id, order_id, kind)
  end
  C-->>A: { written, unchanged, skipped }
  A-->>O: what was recorded
```

- **Recording twice adds nothing**: rows are keyed by Coin's order id and the
  leg (`kind`), because a switch's out and in legs can share one order id.
  Rows typed in without an order id get a stable id from date, type, fund and
  amount, so pasting the same table again adds nothing either. Only rows that
  are new or differ are written.
- **Tied to plans** when exactly one plan fits: a redemption to an SWP from
  that fund, a switch-out to an STP from it, a switch-in to an STP into it
  (by ISIN, or by a loose name match when Coin shows no ISIN).
- **Lock-in per instalment**: units are sold oldest first. Units with no known
  purchase date (bought before the first saved order) go first and, for ELSS,
  count as possibly locked until 3 years after that first order; each saved
  purchase is locked for 3 years from its own date. Future SIP buys aren't
  counted, so the check errs on the careful side. Gains use today's NAV.
- **How long a fund lasts** starts from the money put in (never today's
  value) and grows at Plan's return for the fund's type, which the plan states.
- **Missing migration**: `GET /api/finance/mf-plans` answers
  `needsMigration` (200) instead of failing, and the section says so; the
  write routes answer 409. Nothing else on the page depends on these tables.
- **Same token as Kite sync**: both no-session routes use `syncTokenUser`
  (`src/lib/kiteSyncAuth.ts`): the `cks_` token from the Authorization header,
  its owner's invite and Finance access, and 10 failures per address per 15
  minutes. Both are exempt from the session check in `src/middleware.ts`.
## 4f. Stock tradebook: lots, realised gains and tax

Stocks → From your tradebook works out every lot, sale and tax figure from the
trades in a Zerodha Console equity tradebook. Kite's holdings only give an
average price, so buy dates (and with them short- vs long-term) need the trades.

```mermaid
flowchart LR
  csv["Console equity tradebook CSV<br/>(segment EQ, any past year)"]
  parse["parseEquityTradebook<br/>(in the browser)"]
  imp["POST /api/stocks/trades/import"]
  st[(stock_trades<br/>one row per trade)]
  get["GET /api/stocks/trades"]
  port["/api/portfolio<br/>(today's Kite prices)"]
  lib["src/lib/stockTrades.ts<br/>buildLedgers (FIFO) · realisedByYear<br/>lotViews · harvestPlan · tradeReturns<br/>(pure, unit-tested)"]
  ui["Stocks page<br/>lots · realised gains · harvest · returns"]
  tax["GET /api/stocks/tax?fy=<br/>(latest snapshot prices)"]
  fin["Finance tax view<br/>(owned by finance)"]
  csv --> parse --> imp --> st
  st --> get --> lib
  port --> lib --> ui
  st --> tax --> fin
```

- **No double counting**: each trade is keyed by exchange, trade date and
  trade id (`NSE:2026-05-12:70000016`); imports insert only new keys.
- **FIFO and intraday**: per stock and day, shares both bought and sold that
  day are intraday (speculative income, kept apart); remaining sells use up
  the oldest lots first, as demat holdings are taxed.
- **Tax rules** come from `TAX` in `src/lib/insights.ts`. Long-term means held
  more than 12 months (from the day after the anniversary). The ₹1.25 L
  allowance is shared with equity funds, so `/api/stocks/tax` returns raw
  realised and unrealised gains and the Finance tax view combines them.
- **Sector tags** are a synced setting (`stockSectors` in `SYNC_KEYS`), not a table.
- Computed in the browser for the page (so lots use the same live prices as
  the holdings table) and on the server for `/api/stocks/tax`, with the same
  pure functions.

## 4g. Platform: migrations, setup check, audit log, errors, account data

```mermaid
flowchart LR
  subgraph next["Next.js"]
    mw["middleware.ts<br/>/setup, /api/setup: owners only"]
    setup["/api/setup"]
    acct["/api/account<br/>/api/account/export"]
    audit["/api/audit"]
    errs["/api/errors"]
    instr["instrumentation.ts<br/>onRequestError"]
    events["auth.ts events.signIn<br/>Kite callbacks and logouts<br/>/api/members"]
  end
  files["supabase/migrations/*.sql<br/>(bundled with the routes)"]
  cli["npm run db:migrate<br/>(DATABASE_URL, postgres.js)"]
  db[("Postgres")]
  browser([Browser: error boundaries,<br/>window errors, promises])
  cli -->|each file in a transaction| db
  cli -->|record| ledger[(schema_migrations)]
  files --> setup & acct
  setup -->|probe tables, read ledger| db
  acct -->|rows per user table| db
  events -->|recordAudit| log[(audit_log)]
  acct -->|data_exported, account_deleted| log
  audit --> log
  browser -->|POST, scrubbed| errs --> er[(error_reports)]
  instr -->|scrubbed| er
```

- **db:migrate**: one connection, an advisory lock so two runs can't overlap,
  Supabase role names created first on plain Postgres, each pending file run in
  its own transaction and recorded with its sha256. `--mark-applied` records
  files on databases set up by hand. Works through Supabase's pooler
  (`prepare: false`).
- **Setup check**: environment variables are checked for presence and shape
  only; the response never contains a value. Migration state comes from
  `schema_migrations`, or, when a file isn't recorded, from whether its tables
  answer. Owner-only in middleware (`isOwnerOnlyPath`), in the API
  (`requireOwner`) and in the account menu (only owners get the link).
- **Audit log**: `recordAudit` never throws and never blocks the action. Sign-ins
  come from Auth.js's `signIn` event; Kite connections and disconnections from
  the callback and logout routes (`target` = `app` or `mcp`); invites from
  `/api/members`; exports and deletions from the account routes. Details are
  filtered to short non-secret labels.
- **Errors**: the browser reports from `error.tsx`, `global-error.tsx` and
  `ErrorReporter` (window `error` and `unhandledrejection`), at most 10 distinct
  per page load; server route errors come from `onRequestError`. Both are
  scrubbed (emails, long numbers, tokens, query strings), stored without a
  user, and rate-limited per sender and per server.
- **Export and deletion**: per signed-in user only. Export leaves out Kite keys
  and encrypted columns. Deletion goes table by table
  (invite and audit entries last, so a failure leaves the person able to retry),
  anonymises others' entries that name
  them, writes an anonymous `account_deleted` entry and clears the session
  cookie. The last owner in `MIRADHANA_OWNER_EMAILS` can't delete themselves.

## 4i. Monthly budget

Budget. Everything is in Postgres (migrations 0004 and 0008) behind
`/api/budget/*`; the month view is worked out by pure functions in
`src/lib/budget.ts` (tested in `scripts/test-budget.ts`).

```mermaid
flowchart LR
  setup["Your setup<br/>salary · fixed costs in groups"]
  salaryApi["PUT/DELETE /api/budget/salary"]
  itemsApi["/api/budget/items · /api/budget/starter"]
  importer["Import a statement<br/>(CSV/.xlsx read in the browser)"]
  txApi["POST /api/budget/transactions"]
  salary[(budget_salary<br/>amount from a month on)]
  items[(budget_items · groups via is_group/parent_id<br/>budget_item_amounts from a month on)]
  months[(budget_months<br/>one-month salary, opening balance)]
  txns[(budget_transactions · budget_rules)]
  view["GET /api/budget?month=<br/>salaryFor · matchPlanned · summariseMonth<br/>summariseSetup · spendingPatterns"]
  setup --> salaryApi --> salary
  setup --> itemsApi --> items
  importer --> txApi --> txns
  salary & items & months & txns --> view
```

- **Salary** holds from the month it's set until changed (`salaryFor`); a
  month's own figure in `budget_months` wins, then the fixed salary, then the
  salary credit found in a bank statement.
- **Fixed costs** are items inside one level of groups, each with amounts from
  a month onward, a due day, a category and optional match words. The card
  bill is listed with its due date but not counted as fixed.
- **Bills this month**: `matchPlanned` ticks an item off when a statement line
  has one of its words (or the same amount and category), and marks the rest
  due, overdue, missed or upcoming. Overdue items feed alerts and the morning card.
- **Before 0008**: the code reads items with `select("*")` and the page works
  as before, with a notice naming the migration.

## 4j. Fund NAV data from mfapi.in

Overview → Mutual funds → a fund's detail row. Miradhana's first outside data
source besides Kite: [mfapi.in](https://www.mfapi.in/docs/), free public
AMFI NAV history with no key. The browser never calls it directly.

```mermaid
sequenceDiagram
  participant B as Browser (FundDetail)
  participant R as GET /api/finance/fund-data
  participant M as mfapi.in (cached a day by Next.js)
  participant S as Synced setting fundSchemeCodes
  B->>S: scheme code for this fund?
  alt not matched yet
    B->>R: ?isin=<Kite fund id>&name=<fund name>
    R->>M: /mf/search?q=<name words>
    R->>M: /mf/<code>/latest for the likeliest schemes
    R-->>B: { match (same ISIN) or candidates }
    B->>S: save { code, name, by: isin | picked }
  end
  B->>R: ?code=<scheme code>
  R->>M: /mf/<code>
  alt mfapi.in answers
    R-->>B: { available: true, meta, navs }
    B->>B: navSeries · trailingReturns (src/lib/fundData.ts)
  else down or slow (8 s)
    R-->>B: { available: false } (200)
  end
  B->>B: dayOneReturn from /api/finance/lots (mf_orders)
```

- **Matching**: mfapi.in has no ISIN lookup, so the server searches by the
  fund's name and reads the ISINs of up to 8 likely schemes (Direct and
  Growth first). An exact ISIN match is saved on its own; otherwise the
  person picks once. Saved as the synced setting `fundSchemeCodes`, so no table.
- **Caching**: `fetch(..., { next: { revalidate: 86400 } })` keeps each
  mfapi.in answer for a day on the server; the browser may reuse an answer for
  an hour. `MFAPI_URL` points it elsewhere (a mirror or a test stand-in).
- **XIRR from day one** uses every saved order for the fund and today's value,
  only when the orders explain every unit held (`buildLots` finds no units of
  unknown date); otherwise the row says which orders are missing.
- **Down or blocked**: the route answers 200 with `available: false`, the row
  says so, and nothing else on the page depends on it.


## 4k. Brokers: one portfolio from several

`src/lib/brokers.ts` is the broker registry: Zerodha, INDmoney, Upstox, FYERS and Dhan connect by
signing in on the broker's MCP server (`mcp-oauth`), Groww and Angel One by uploading
their holdings file (`upload`), and a CAS statement (`cas`, `upload`) is read in the
browser by `src/lib/cas.ts` (only fund rows reach the server, and only the part
no connected broker counts is added); `manual` and `demo` are places holdings
come from. Every page carries a Content-Security-Policy (`next.config.ts`) so a
statement read in the browser can't be sent anywhere in the background. Each saved holding names its broker (`holding_snapshots.broker`,
migration 0010), so the same fund at two brokers is two rows of one snapshot
and one row on screen whose `brokers` parts add up.

A sync (`src/lib/brokerSync.ts`) reads the brokers it can, and `consolidate`
replaces only those brokers' holdings, keeping the last saved holdings of
every other broker until it is disconnected in Settings (holdings pushed with
the Kite sync token have no stored connection, and still stay). A broker that
is slow or signed out never looks sold. Snapshots are saved only when something changed, as before.

**The demo makes way for real data.** The demo seeds its made-up holdings at
real broker names (Zerodha, Groww, Angel One), so a sync would keep them next
to real ones. Outside the public demo, every real save (`saveConsolidated`,
and a CAS upload before it compares) first calls `dropDemoBeforeSave`, which
deletes exactly the rows the seed wrote for stocks and funds: demo snapshots
(their holdings and money moves go with them), SIPs and SIP history of the
made-up funds, fund orders, the SWP and STP, and stock trades. Budget and
settings stay. `GET /api/portfolio` says `madeUp: true` while the demo is what
it shows, so the CAS preview doesn't count made-up funds as already held, and
Settings lists the demo's made-up connections only then. Design record:
[demo-makes-way](../specs/demo-makes-way.md).

Everything about brokers lives on its own page, **Settings → Brokers**
(`/settings/brokers`): one list with a row per broker from `connectorCatalog`,
its connections under it. **Connect** always does something: it signs in, opens
the upload, or says which data source or key this install is missing. Your own
Kite app, the Kite sync token and manual holdings follow. Every sign-in returns there.

A broker's sign-in opens in a pop-up (`BrokerSignInLink`, `src/lib/popup.ts`):
the same `login` route with `next=/settings/brokers/done`, a page outside the
app that reports the outcome over a `BroadcastChannel` and closes. The page
behind it then reloads with the same `?broker=` or `?kite=` as before. On a
phone, or with pop-ups blocked, it is an ordinary link in the same tab. A
pop-up changes nothing about which addresses a broker accepts.

Groww's sign-in accepts just the apps it already knows, so Groww uploads a file
too. `BrokerUpload` opens Excel or CSV in the browser (`readSpreadsheetRows`) and
sends only the holdings table (`holdingsTable`), without the name and client code
above it. Those files name companies, not tickers, so `consolidate` gives rows
with the same ISIN one symbol.
When the database refuses to save a client id or a connection, `mustSave`
(`src/lib/db.ts`) throws `NotSaved` and the sign-in returns with `not-saved`.
When a broker refuses to register the install's address, as INDmoney does for
addresses it hasn't approved, `registerClient` throws `McpError` with code
`address-not-approved` and the sign-in returns with `not-approved`.

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant S as Settings → Brokers
  participant L as /api/brokers/indmoney/login
  participant G as INDmoney MCP (mcp.indmoney.com)
  participant C as /api/brokers/indmoney/callback
  participant D as Database
  U->>S: Connect INDmoney
  S->>L: GET
  L->>G: discover OAuth metadata, register client (once; refused address: back to Settings, ?broker=not-approved)
  L->>D: save the client id (refused: back to Settings, ?broker=not-saved)
  L-->>U: redirect to INDmoney's sign-in (PKCE, state cookie)
  U->>G: signs in on INDmoney's page
  G-->>C: redirect with code and state
  C->>G: swap code for token
  C->>D: save token encrypted (broker_connections)
  C->>G: tools/list, then read tools only (holdings)
  C->>D: consolidated snapshot when something changed
  C-->>U: back to Settings, ?broker=connected
```

**Read-only.** `src/lib/mcpClient.ts` speaks MCP over streamable HTTP for any
broker and calls `assertReadOnlyCall` before every `tools/call`: the tool must
be on `READ_ONLY_TOOLS`, its `mode` allowed, and no name or argument may name
an action (order, GTT, alert, transfer and so on). Tools marked destructive
are skipped. Kite MCP offers order tools; Miradhana never
calls them. INDmoney MCP has no order tools; Miradhana calls only its
`networth_holdings`, a list of every holding that `splitMixedRows` splits into
Indian stocks and funds (US stocks, deposits and the like are left out and
counted on the connection).

**Counted once.** INDmoney also shows accounts linked from other brokers
(`showsLinkedAccounts` in the registry). For such a broker the client sorts
the rows by where they are held (`sortByHeldAt`): its own, linked from a
broker Miradhana connects (`BrokerRead.linked`), or not said
(`BrokerRead.unsure`). `consolidate` lets a direct connection win: linked rows
are dropped when that broker is read or has saved holdings, unsure rows when a
direct broker holds the same fund or stock. What it drops comes back as
`leftOut`, and the sync writes it on the connection (`leftOutNote`). Design
record: [brokers](../specs/brokers.md#indmoney-23-dec-2026).

## 4l. Ask: questions answered from your own data

Decision [0013](../decisions/0013-ask-tool-calling.md), design record
[ask-miradhana](../specs/ask-miradhana.md).

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant R as POST /api/ask
  participant L as askLoop.ts
  participant O as Ollama (same machine or private network)
  participant T as askTools.ts (this person only)
  P->>R: question, or the id of a suggested one
  R->>R: requireUser, same site, size, engine
  alt suggested question
    R->>T: its one tool
    T-->>L: figures
  else typed question (local engine)
    L->>T: up to 3 look-ups of earlier answers, checked and run again
    loop 4 rounds and 8 look-ups at most
      L->>O: rules, tools, earlier turns, question (PAN, e-mail, phone removed)
      O-->>L: call a tool, or answer
      L->>T: checked arguments
      T-->>L: figures with ids
    end
  end
  L->>L: fill in [[id]], drop sentences with any other number
  L-->>P: status, sentences, figures used
```

The 24 ready-made questions (`SUGGESTIONS` in `askAnswers.ts`) are each one tool,
its arguments and sentences with places for figures. Without a model, the box
on the page finds the one that fits what is typed (`matchSuggestions`), in the
browser.

The tools call the functions behind `/api/finance/*`, `/api/budget` and
`/api/stocks/insights`, so answers match the pages, and they only read.
`readAskSettings` refuses an Ollama address that is public and Ollama's cloud
models. The browser still talks only to Miradhana.

## 5. Settings sync

```mermaid
sequenceDiagram
  participant B as Browser (zustand, localStorage "miradhana-v1")
  participant S as StateSync
  participant API as /api/state
  participant DB as app_state (+ app_state_history trigger)

  S->>API: GET on load
  API->>DB: rows for user
  API-->>S: values
  S->>B: server wins: overwrite local keys
  B-->>S: user edits (planner, purposes, targets, hidden modules…)
  S->>API: PUT changed keys (debounced)
  API->>DB: upsert, and the trigger keeps every previous value
```

Synced keys live in `src/lib/syncKeys.ts`. Alert rules and dismissed or
snoozed alerts (`alertRules`, `alertDismissals`) sync this way too, so no table
holds them. Portfolio numbers are never stored in
the browser beyond the current session; they always come from `/api/portfolio`.

## 6. Data model

```mermaid
erDiagram
  members { text email PK  text invited_by  timestamptz invited_at }
  person_databases { text user_id PK  text connection_enc  timestamptz connected_at }
  kite_connections { text user_id PK  text api_key  text api_secret_enc  text access_token_enc  timestamptz token_expires_at  text kite_user_id }
  kite_mcp_clients { text redirect_uri PK  text client_id }
  kite_mcp_connections { text user_id PK  text access_token_enc  timestamptz token_expires_at  text kite_user_id }
  kite_sync_tokens { text user_id PK  text token_hash UK  text token_hint  timestamptz last_used_at }
  snapshots { uuid id PK  text user_id  timestamptz taken_at  numeric mf_invested  numeric mf_current  numeric stocks_invested  numeric stocks_current }
  holding_snapshots { uuid snapshot_id FK  text kind  text instrument_id  text broker  numeric units  numeric invested  numeric current  jsonb extra }
  broker_connections { text user_id PK  text id PK  text broker  text method  text server_url  text access_token_enc  text refresh_token_enc  timestamptz token_expires_at  text status  timestamptz last_synced_at }
  mcp_oauth_clients { text server_url PK  text redirect_uri PK  text client_id }
  investments { bigint id PK  text user_id  uuid snapshot_id FK  timestamptz at  text instrument_id  text type  numeric amount }
  sips { text user_id PK  text fund_id PK  numeric amount  text status  bool step_up }
  sip_events { bigint id PK  text user_id  timestamptz at  text fund_id  text event  numeric old_amount  numeric new_amount }
  app_state { text user_id PK  text key PK  jsonb value }
  app_state_history { bigint id PK  text user_id  text key  jsonb value  timestamptz changed_at }
  mf_orders { text user_id PK  text order_key PK  text broker  text source  text fund_id  text fund  text transaction_type  bool is_sip  numeric amount  numeric units  numeric nav  date traded_on }
  mf_plans { text user_id PK  text id PK  text kind  text from_fund_id  text to_fund_id  numeric amount  numeric units  int day_of_month  date starts_on  date ends_on  text status }
  mf_plan_transactions { text user_id PK  text order_id PK  text kind PK  date traded_on  text fund_id  text fund  numeric amount  numeric units  numeric nav  text plan_id  text source }
  stock_trades { text user_id PK  text trade_key PK  text broker  text source  text symbol  text isin  text exchange  text transaction_type  numeric quantity  numeric price  date traded_on  text order_id  text trade_id }
  budget_items { text user_id PK  text id PK  text name  text parent_id  bool is_group  text category  int due_day  text payee  text starts_month  text stops_month }
  budget_item_amounts { text user_id PK  text item_id PK  text from_month PK  numeric amount }
  budget_extras { text user_id PK  text id PK  text month  text name  text category  numeric amount }
  budget_salary { text user_id PK  text from_month PK  numeric amount  int credit_day }
  budget_months { text user_id PK  text month PK  numeric salary  numeric opening_balance  jsonb paid_by_hand }
  budget_transactions { text user_id PK  text txn_key PK  text account  date occurred_on  text description  text merchant  numeric amount  text direction  text category  text item_id  numeric balance }
  budget_rules { text user_id PK  text pattern PK  text category }
  schema_migrations { text filename PK  text checksum  timestamptz applied_at }
  audit_log { bigint id PK  timestamptz at  text actor  text action  text target  jsonb detail }
  error_reports { bigint id PK  timestamptz at  text source  text kind  text message  text path  text digest }

  snapshots ||--o{ holding_snapshots : contains
  snapshots ||--o{ investments : "money moves found in"
  sips ||--o{ sip_events : "changes logged in"
  app_state ||--o{ app_state_history : "previous values"
  mf_plans |o--o{ mf_plan_transactions : "instalments recorded"
  budget_items ||--o{ budget_item_amounts : "amount from a month"
  budget_items ||--o{ budget_items : "items in a group"
  budget_items |o--o{ budget_transactions : "tied by hand"
```

Migrations live in `supabase/migrations/` and are applied in order with
`npm run db:migrate` (recorded in `schema_migrations`) or in the Supabase SQL
editor, saved there under the migration's file name (see CONTRIBUTING.md).
They're written to be re-runnable (`if not exists`). The budget's
`0008_budget_setup.sql` (fixed salary, groups) is optional at first: the code
falls back to the month-by-month salary until it's applied.

**Whose rows are whose**: every table with a `user_id` column holds one
person's rows (keyed by their lower-case email), plus `members` (keyed by
`email`) and `audit_log` (`actor`). `holding_snapshots` belongs through
`snapshots` (cascade delete). `kite_mcp_clients`,
`schema_migrations` and `error_reports` are shared and hold no one's data
(`error_reports` deliberately stores no user). Export and deletion find these
tables from the migration files themselves (`userTables()` in
`src/lib/migrations.ts`), so a table added by a later migration is covered
without code changes.

## 7. Security

- **Access**: in `google` mode, Google sign-in plus invite list, the session checked in middleware on every
  request and the invite again in every API route (`requireUser`, `requireOwner`).
  `open` mode is for a single person on a private machine or network; Supabase
  or your own database without sign-in, or a half set up sign-in, is `locked` (503) unless explicitly allowed.
- **Secrets at rest**: broker secrets and tokens and the saved database
  connection use envelope encryption (`src/lib/sealedSecrets.ts`): each has its
  own AES-256-GCM data key, sealed by the master key and bound to its table,
  column and row. `src/lib/secretColumns.ts` lists them all. The master key is
  `MIRADHANA_ENCRYPTION_KEY`, or derived from `AUTH_SECRET` with HKDF-SHA256.
- **Database address**: a host typed in Settings is looked up once, every
  address is checked (cloud metadata never, private networks only on installs
  marked private) and the connection goes to those addresses only, with the
  certificate verified. Errors shown are Miradhana's own words.
- **OAuth hygiene**: one-time `state` on both Kite routes; PKCE (S256) for
  quick connect with the verifier only in an encrypted, httpOnly, path-scoped
  cookie; `next` redirect targets limited to same-site paths.
- **Modules and sources that are off** are blocked in middleware (redirect or
  404), not just hidden.
- **Imports**: card statements and Console tradebooks are parsed in the
  browser; the server re-validates every row (type, amount, date, size limits)
  and only statement totals per category are kept.
- **Kite sync tokens**: sent in the `Authorization` header (never the
  URL), stored only as a SHA-256 hash, rate limited.
- **Read-only Kite**: Miradhana reads fund orders for SIP history but never
  places, changes or cancels orders.
- **Database**: service role key on the server only; RLS on with no policies. Each migration grants its tables to `service_role`, because Supabase no longer does; `anon` and `authenticated` get nothing.

## 8. Delivery workflow

```mermaid
flowchart LR
  spec["design record<br/>docs/specs/"] --> fc["feature check<br/>written first"]
  fc --> b["branch<br/>feat/ fix/ chore/ …"]
  b --> v{"npm run verify<br/>lint · knip · tests · docs<br/>build · smoke · feature checks"}
  v -- fails --> fix["read logs and screenshots,<br/>fix (≤ 5 rounds)"]
  fix --> v
  v -- passes --> c["commits<br/>Conventional Commits<br/>(commit-msg hook)"]
  c --> p["git push -u origin HEAD<br/>(pre-push blocks main)"]
  p --> pr["pull request into main"]
  pr --> ci["CI<br/>type-check · lint · unused code<br/>unit tests · build · migrations<br/>demo-mode smoke test<br/>commit messages · architecture doc"]
  pr --> pv["Vercel preview deployment"]
  pr --> sa["Strip AI attribution<br/>(cleans PR text and comments)"]
  ci --> m{"scripts/agents/ship.sh<br/>verify stamp matches,<br/>CI green?"}
  pv --> m
  m -- squash and merge --> main[(main)]
  main --> prod["Vercel production"]
```

Lint also enforces readable names (no single-letter or abbreviated
identifiers); see [CONTRIBUTING.md](../../CONTRIBUTING.md#code-standards-react--typescript).

CI jobs (`.github/workflows/ci.yml`), on every pull request:

| Job | Runs |
| --- | --- |
| Type-check and build | `npm run lint`, `npm run knip`, `npm run unused:css`, `npm test`, `npm run docs:schema -- --check`, `npm run docs:check`, `npm run build`, `npm run traces:check` (server functions carry only what they need) |
| Database migrations | `npm run db:migrate` twice against a fresh Postgres 16 (second run must apply nothing) |
| Demo-mode smoke test | build, start with no environment, then `scripts/agents/smoke.py` (Python Playwright) opens every page and `scripts/agents/feature_checks.py` runs every feature check, at desktop and phone width; `scripts/agents/sign_in_check.py` then runs the build with Google sign-in on; screenshots are uploaded |
| Commit messages | Conventional Commits, no AI co-author lines, this document kept current, and feature docs kept current (`docs-check.ts --changed`) |

CI also fails a pull request that changes API routes, migrations, the
middleware, modules or data sources without updating this document.

The loop each agent runs, the agents and who reviews what:
[.claude/skills/feature-loop/SKILL.md](../../.claude/skills/feature-loop/SKILL.md),
[CLAUDE.md](../../CLAUDE.md#module-subagents) and
[decision 0012](../decisions/0012-feature-loop-and-merging.md).

| Harness piece | What it does |
| --- | --- |
| `scripts/agents/verify.sh` | the gate: every check below in order; on a pass, stamps the tree it checked |
| `scripts/agents/feature_checks.py` + `features/*.py` | uses each feature in demo mode at 1440 and 390 px and compares the screen with the API |
| `scripts/agents/docs-check.ts` | routes in api.md, design records complete and listed, features change with their docs |
| `scripts/agents/loop.sh` | verify, then Claude Code fixes what failed, repeated (5 rounds at most) |
| `scripts/agents/ship.sh` | merges a pull request only when the verify stamp matches its code, CI is green, and a change to the screen has screenshots attached in its description |

Details and branch names: [CONTRIBUTING.md](../../CONTRIBUTING.md).

## 9. Code map

| Path | What it is |
| --- | --- |
| `src/middleware.ts`, `src/auth.config.ts` | access mode (open, google, locked) and module / data-source gate for every request (the ingest routes check their own token) |
| `src/lib/config.ts`, `src/lib/modules.ts`, `src/lib/dataSources.ts`, `src/lib/useModules.ts` | configuration from the environment: access and storage mode, modules and data sources on for the install; module and source registries |
| `src/lib/embeddedDb.ts`, `src/lib/postgrest.ts`, `src/lib/demoSeed.ts` | built-in database: PGlite with the migrations, a PostgREST subset for supabase-js, the demo data |
| `src/lib/holdingsCsv.ts`, `src/app/api/portfolio/import`, `src/components/settings/`, `src/app/settings/` | manual data source: holdings CSV; Settings → General (modules, alerts, data sources), Settings → Brokers, Settings → Database (owners) and Settings → Account (people, your data, activity), each a page inside `SettingsPage`; `SettingsTabs` switches between them |
| `src/auth.ts`, `src/lib/access.ts`, `src/lib/apiAuth.ts` | Auth.js config, owner/member checks, API guards |
| `src/lib/db.ts` | server-only database client: Supabase (10 s timeout) or the built-in database |
| `src/lib/crypto.ts`, `src/lib/sealedSecrets.ts`, `src/lib/secretColumns.ts`, `src/lib/secretsStore.ts` | envelope encryption, the keys from the environment, every encrypted column, encrypting again after a key change |
| `src/lib/ownDatabase.ts`, `src/lib/postgresDb.ts`, `src/lib/mysqlDb.ts`, `src/lib/restCall.ts`, `src/lib/postgrest.ts`, `src/lib/sqliteDb.ts`, `src/lib/tableRest.ts`, `src/lib/tableMigrations.ts`, `src/lib/snapshotWrites.ts`, `src/lib/databaseUrl.ts`, `src/lib/databaseFile.ts`, `src/lib/databaseSettings.ts`, `src/lib/settingsRequest.ts`, `src/lib/migrationRunner.ts` | your own database: the engine for each kind and its pool, reading a database call and turning it into SQL, saving a snapshot without a database function, connection strings and address checks, the encrypted file, what Settings → Database does, its request guards, applying migrations |
| `src/lib/personDatabase.ts`, `src/lib/personTables.ts`, `src/lib/requestPerson.ts`, `src/lib/personPages.ts`, `src/lib/invitation.ts`, `src/app/api/me/database/` | invited people's own databases: the connection for each person, which tables stay with the install, who a request is for, the pages that open without one, the ready-written invitation |
| `src/lib/kite.ts`, `src/lib/kiteStore.ts` | Kite Connect client, mappers, stored app credentials |
| `src/lib/kiteMcp.ts`, `src/lib/kiteMcpStore.ts` | Kite MCP OAuth + MCP client, stored quick-connect tokens |
| `src/app/api/portfolio` | live fetch, snapshots, fallback to saved data |
| `src/app/api/kite/*`, `src/app/api/kite-mcp/*` | the two Kite sign-in routes |
| `src/lib/brokers.ts`, `brokerMcp.ts`, `mcpClient.ts`, `brokerStore.ts`, `brokerSync.ts`, `instruments.ts`, `src/app/api/brokers/*`, `src/components/brokers/`, `src/components/settings/BrokersSection.tsx`, `BrokerUpload.tsx`, `CasUpload.tsx`, `src/lib/cas.ts`, `src/components/overview/ByBrokerCard.tsx` | brokers ([4k](#4k-brokers-one-portfolio-from-several)): registry, read-only MCP rule, generic MCP OAuth client, stored connections, consolidated sync, CAS statements read in the browser, broker pills, filter and By-broker card |
| `src/lib/sim.ts`, `src/lib/simDefaults.ts` | SIP projection (monthly compounding) with Plan's step-ups and Fine-tune returns, used by the FI year and saved plans |
| `src/lib/sipPlan.ts`, `src/lib/goalSimulator.ts`, `src/components/finance/SipPlanner.tsx` (with `PlanSnapshot`, `GoalReverse` for "What SIP do I need?", `GoalReach` for "Can my SIP get me there?", `PlanSimulationChart`, `PlanReturnChoice`, `PlanGoalFields`, `PlanYearsTable`, `PlanRoadAhead`, `SavedPlans`, `SipStepUps`); method in [projections.md](projections.md) | Plan: monthly SIP from the saved SIPs (never saved here), one yearly step-up with per-fund overrides, changes and single months; the month the money put in reaches the target, and (`whenWorthReaches`) the month its worth does at the return set in Plan (`effectiveReturns` in `src/lib/sim.ts`: one rate, 10% by default, or rates by fund type), added monthly (`growWithReturns`); `requiredSip`, `requiredReturn`, `simulateNeed` and `simulateReach` give each answer with the chart lines it comes from; `planYears` for the table by year and `planSips` + `firstCrossings` for the road ahead (`PlanRoadAhead.tsx`) |
| `src/lib/planning.ts`, `src/app/api/finance/lots`, `src/components/finance/SipCalendar.tsx`, `SellCheck.tsx` | mutual fund planning: SIP calendar, purchase lots with ELSS lock-in and exit load |
| `src/lib/mfWithdrawals.ts`, `mfPlansDb.ts`, `useMfPlans.ts`, `kiteSyncAuth.ts`, `src/app/api/finance/mf-plans`, `plan-transactions`, `coin-ingest`, `src/components/finance/Withdrawals.tsx` (with `PlanForm`, `RecordTransactions`, `RecordedTransactions`, `WithdrawalHistory`) | SWP and STP plans: instalment dates, how long a fund lasts, ELSS lock-in and tax per instalment, redemptions and switches recorded from Coin |
| `src/lib/fundData.ts`, `mfapi.ts`, `src/app/api/finance/fund-data`, `src/components/finance/FundDetail.tsx` | fund NAV data from mfapi.in: scheme matching by ISIN, NAV chart, trailing returns, XIRR from day one |
| `src/lib/insights.ts` | Finance calculations: XIRR, rebalancing, FIRE, tax, SIP checks, net worth, spending categories, scenarios |
| `src/lib/financeDb.ts`, `returnsDb.ts`, `portfolioDb.ts` | server-side reads behind `/api/finance/*` and `/api/portfolio` |
| `src/lib/budget.ts`, `budgetDb.ts`, `budgetClient.ts`, `xlsx.ts`, `spreadsheetRows.ts` (broker files too), `src/components/finance/budget/`, `src/app/api/budget/` | monthly budget: your setup (fixed salary from a month onward, fixed costs by group, starter items, salary minus fixed costs), matching, totals, patterns, statement parsing and Excel reading (pure, tested); database access (works before migration 0008); Budget page (`Spending.tsx`) and Overview card; API |
| `src/app/{page,plan,insights,budget,tax,history}`, `src/components/ModulePage.tsx`, `src/components/finance/` | finance modules: Overview (`src/app/page.tsx`: tabs Summary, Net worth and Holdings with the funds in `Holdings.tsx`), Plan (`SipPlanner.tsx`), Insights, Tax (`tax/TaxYear.tsx`: `src/lib/incomeTax.ts` for both regimes, `src/lib/taxYear.ts` for this year's fund gains, `src/lib/useTaxGains.ts`; salary slips in `tax/SalarySlipsCard.tsx` and `tax/SalarySlipForm.tsx` with `src/lib/salarySlips.ts`, slip PDFs read in the browser by `src/lib/readPdfText.ts` with pdf.js), Budget (budget + earlier totals in `Spending.tsx`), History (`SipHistory.tsx`, `FinanceHistory.tsx`) |
| `src/lib/overview.ts`, `src/lib/useOverviewData.ts`, `src/components/overview/` | Overview's morning card (change since the last snapshot, SIPs today, bills this week, one suggested action) and weekly review (money in, SIP changes, budget for a Monday–Sunday week); pure and tested, plus a loader that reads `/api/finance/history` and `/api/budget?month=` once per visit |
| `src/lib/fundInsights.ts` | Overview's fund table: per-fund rows, sorting, summary (best, weakest, largest) |
| `src/lib/appPath.ts`, `src/lib/useAppPath.ts`, `src/components/AppLink.tsx` | the app's and the demo's addresses, and links that stay in the demo |
| `src/app/page.tsx`, `src/components/landing/`, `src/lib/landing.ts` | the public landing page: the example planner (Plan's own simulator), questions with made-up answers, and which screens stand outside the app |
| `src/components/AskBar.tsx`, `src/lib/ask.ts` | the ask box on top of every page: common questions, pages, funds and stocks, matched in the browser |
| `src/components/PageTabs.tsx` | splits a long page (Overview, Stocks, Budget, Insights, History, Tax) into tabs; the open one is in the address as `?tab=`, and a `#section` link opens the tab that holds it |
| `src/components/Sparkline.tsx`, `src/lib/trend.ts` | small trend lines of worth and gain from the saved snapshots |
| `src/components/AccountMenu.tsx`, `Nav.tsx` | side menu and phone tab bar built from the enabled modules minus hidden ones (`menuModules`); account flyout with Settings, theme and sign-out |
| `src/lib/askAnswers.ts`, `askLoop.ts`, `askOllama.ts`, `askTools.ts`, `askClient.ts`, `src/app/api/ask`, `src/components/ask/` | Ask: figures, suggested questions and the made-up-number check (pure, tested); the tool loop; the Ollama connection; read-only tools; the page's side of the stream; route; chat |
| `src/lib/undo.ts` | Undo toast for deletes and ticks |
| `src/lib/stockInsights.ts` | stock concentration warnings and movers |
| `scripts/test-*.ts` | unit tests (`npm test`, run in CI) |
| `scripts/dev/fake-supabase.ts` | the built-in database with demo data behind a Supabase-compatible API (`npm run db:fake`) |
| `scripts/agents/broker_sign_in_check.py` | connects Upstox and Zerodha against a stand-in broker: in the pop-up, with it blocked, and on a phone |
| `scripts/agents/smoke.py`, `sign_in_check.py`, `verify.sh` | demo-mode smoke test of every page; the same build with Google sign-in on (Google's addresses are answered by `google-addresses.mjs`, so it needs no internet); the full local gate |
| `src/components/KiteConnect.tsx` | the Kite widget on Settings → Brokers, and how a sign-in went (shown by `DataStatus.tsx`, the one line per page about where the numbers come from) |
| `src/components/StateSync.tsx`, `PortfolioLoader.tsx` | browser ↔ server sync |
| `supabase/migrations/` | database schema and `ingest_snapshot` |
| `src/lib/sipHistory.ts`, `mfOrdersDb.ts`, `src/components/finance/SipHistory.tsx` | SIP history by financial year: tradebook parsing, fund × month grid, saved orders |
| `src/lib/stockTrades.ts`, `stockTradesDb.ts`, `src/components/stocks/`, `src/app/api/stocks/` | stock tradebook: CSV parsing, FIFO lots, realised gains and tax by financial year, harvesting, returns; sector allocation; `/api/stocks/trades`, `/trades/import`, `/tax` |
| `scripts/db-migrate.ts`, `src/lib/migrations.ts`, `src/lib/migrationFiles.ts` | `npm run db:migrate`; pure helpers (order, pending, checksums, tables per migration, user tables) shared with setup, export and deletion |
| `src/lib/setupCheck.ts`, `setupDb.ts`, `src/app/setup`, `src/app/api/setup` | owner-only setup check |
| `src/lib/account.ts`, `accountDb.ts`, `src/app/api/account` | data export (JSON, CSV) and account deletion |
| `src/lib/audit.ts`, `auditDb.ts`, `src/app/api/audit` | audit log: actions, wording, writing and reading |
| `src/lib/errorReports.ts`, `errorReportsDb.ts`, `reportError.ts`, `src/instrumentation.ts`, `src/app/api/errors` | error reporting from the browser and server routes |
| `src/lib/ownerOnly.ts` | owner-only paths, enforced in middleware |
| `src/components/platform/` | setup check, error list, account section, activity log, error reporter |
