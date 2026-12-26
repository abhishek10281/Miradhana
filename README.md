# Miradhana

**Plan your future wealth.** *Mirai* (Japanese: the future) + *Dhana* (Sanskrit: wealth).

Miradhana is a self-hostable financial planning app for Indian investors: mutual funds and SIPs, stocks, net worth, a monthly budget and this year's income tax, with projections that show where your SIPs take you. It is plug and play: it runs with no accounts and made-up data out of the box, and you switch on only the pieces you need: a real database, Google sign-in, Zerodha Kite.

> No personal data lives in this repo. Demo figures are invented; placeholders look like `you@example.com`.

## Quick start (zero config)

```bash
npm install
npm run dev            # http://localhost:3000
```

That's it. With no environment variables Miradhana:

- runs a **built-in Postgres** (PGlite) inside the server process, in memory, with every migration applied;
- loads **demo data**: five made-up funds, four stocks, five months of snapshots, a budget, trades, salary slips and SWP/STP plans;
- opens without sign-in as one local user (`you@example.com`, shown as "You").

Nothing is sent anywhere except public NAV look-ups (api.mfapi.in) for fund charts. Restarting the server resets the demo. To keep your own data between restarts, set `MIRADHANA_DATA_DIR=.miradhana-data` (see below).

## Plug in what you need

### Modules

Every feature is a module. All are on by default; `MIRADHANA_MODULES` picks a subset for the whole install, and each person can hide modules from their own menu in **Settings → Modules**. A module that is off on the server disappears from the menu, its page redirects home and its API answers 404.

| Module (key) | What it does | What it needs |
| --- | --- | --- |
| Overview (`overview`) `/overview` | Money put in, worth today and gain, net worth, every fund and SIP, a today card, alerts and a weekly review | A data source with holdings (demo data works) |
| Plan (`plan`) `/plan` | "What SIP do I need by a date?" and "Can my SIP get me there?", step-ups, a chart or table by year, the road ahead, saved plans to compare | Nothing: works from your SIPs, or from numbers you type |
| Insights (`insights`) `/insights` | Returns and XIRR, rebalancing against a target split, financial-independence year, missed SIPs, SIP calendar, exit load and ELSS lock-in, SWP and STP plans | A data source with holdings; history grows with each snapshot |
| Budget (`budget`) `/budget` | Monthly budget: salary, fixed costs in groups, bank and card statement import (read in your browser), bills due, spending patterns | A database (the built-in one works) |
| Tax (`tax`) `/tax` | This year's income tax under both regimes: salary slips (PDF read in your browser), capital gains from fund orders and the stock tradebook, deductions, TDS, advance tax dates | Nothing required; fund orders and a tradebook import fill in the gains |
| Stocks (`stocks`) `/stocks` | Holdings, today's movers, concentration and sector warnings; from a tradebook: lots, realised gains, tax-free gain harvesting, returns | Stock holdings from a data source; a Console tradebook CSV for lots and gains |
| History (`history`) `/history` | SIPs by financial year with missed instalments, money in and out, SIP changes over time, redemptions and switches | Snapshots (saved automatically) and fund orders or a tradebook import |
| Ask (`ask`) `/ask` | Questions about your own money, answered from your own data with the figures behind each answer | Nothing for the suggested questions; a model in [Ollama](https://ollama.com) to type your own |

Settings (`/settings`, with Brokers at `/settings/brokers`, Database for owners at `/settings/database` and Account at `/settings/account`) and the setup check (`/setup`) are always there.

### Data sources

Where your holdings come from. `MIRADHANA_DATA_SOURCES` (default `demo,manual,kite-mcp,indmoney-mcp,upstox-mcp,fyers-mcp,dhan-mcp`) lists the ones that are on; `all` turns on every source. **Nothing requires Kite**, and nothing asks for an account until you click Connect.

| Source (key) | What it does | What it needs |
| --- | --- | --- |
| Demo data (`demo`) | A made-up portfolio loaded into the built-in database on first start. Your first real connection, upload or import clears its stocks and funds, so only your own holdings show; switching `demo` off clears them on the next start | Nothing. Only used with the built-in database |
| Manual entry and CSV (`manual`) | Upload the holdings file from Groww (Excel) or Angel One (Excel or CSV), or a CAS statement, in Settings → Brokers; paste or upload holdings as CSV under Your holdings (template included: `type,name,id,category,units,invested,current,sip`), import Console tradebooks, bank and card statements, type in assets and salary slips | A database (the built-in one works) |
| Kite, own app (`kite`) | Live mutual funds, SIPs, stocks and fund orders from your own free Kite Connect **Personal** app; the API secret is encrypted (AES-256-GCM) before it's stored. Also enables the sync token and Coin SWP/STP ingest | A Kite Connect app with Redirect URL `https://<your-domain>/api/kite/callback`, an encryption key (`MIRADHANA_ENCRYPTION_KEY` or `AUTH_SECRET`) |
| Kite quick connect (`kite-mcp`) | One click: sign in on Zerodha's page; funds and stocks through Zerodha's hosted Kite MCP service (OAuth with PKCE). No API keys, no SIP list | An encryption key; optional `KITE_MCP_URL` for a self-hosted Kite MCP server |
| INDmoney (`indmoney-mcp`) | Sign in on INDmoney's own page; Indian stocks and mutual funds through INDmoney's official MCP server (`mcp.indmoney.com`). US stocks and deposits are left out for now | A database and an encryption key; optional `INDMONEY_MCP_URL` |
| Upstox (`upstox-mcp`) | Sign in on Upstox's own page, once a day; stocks and mutual funds through Upstox's official MCP server (`mcp.upstox.com`) | A database and an encryption key; optional `UPSTOX_MCP_URL` |
| FYERS (`fyers-mcp`) | Sign in on FYERS' own page; stocks and mutual funds through FYERS' official MCP server (`mcp.fyers.in`) | A database and an encryption key; optional `FYERS_MCP_URL` |
| Dhan (`dhan-mcp`) | Sign in on Dhan's own page; stocks through Dhan's official MCP server (`mcp.dhan.co`) | A database and an encryption key; optional `DHAN_MCP_URL` |

**Brokers.** Connect as many as you like in **Settings → Brokers**: one list with a **Connect** on every broker. It signs you in on the broker's own page, opens the file upload, or says exactly what your install is missing (usually `MIRADHANA_ENCRYPTION_KEY`). Zerodha (either Kite source), INDmoney, Upstox, FYERS and Dhan by signing in, Groww and Angel One by uploading the holdings file you download there, and a CAS statement from CAMS or KFintech for funds bought anywhere else (all part of `manual`). The CAS PDF is read in your browser; only fund rows are saved, never your PAN or contact details. Miradhana merges them into one portfolio: every fund and stock carries a pill for each broker it sits at, lists filter by broker, and Overview shows a "By broker" split. INDmoney also shows accounts you linked from other brokers; a broker you connect directly wins, so the same shares are never counted twice, and Settings names anything left out.

Miradhana only reads from brokers; it never places orders. Kite's and Dhan's MCP servers can place orders (INDmoney's and Upstox's can't), so every tool call is checked against a list of read tools before it is sent. Kite ends every session at 6 AM IST, so it's one sign-in a day.

### Infrastructure (all optional)

| Add-on | Switch it on with | Without it |
| --- | --- | --- |
| Keep data on disk | `MIRADHANA_DATA_DIR=.miradhana-data` | Built-in database in memory, reset on restart |
| Hosted Postgres (Supabase) | `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) + `SUPABASE_SERVICE_ROLE_KEY`, then `DATABASE_URL=... npm run db:migrate` | Built-in database |
| Postgres, MySQL 8, MariaDB 10.6+ or a SQLite file | Settings → Database (owners), or `MIRADHANA_DATABASE_URL` on hosts that keep no files | Built-in database |
| Google sign-in and invites | `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `MIRADHANA_OWNER_EMAILS` (all four) | One local user, no sign-in |
| Typed questions in Ask | [Ollama](https://ollama.com), `ollama pull qwen3:8b`, `MIRADHANA_ASK_ENGINE=local` | Suggested questions only |
| Encryption key for broker secrets | `MIRADHANA_ENCRYPTION_KEY` (`openssl rand -base64 32`) | Derived from `AUTH_SECRET`; with neither, no broker can be connected |

Safety rule: with Supabase or your own database and no Google sign-in, or with only some of the four sign-in settings, Miradhana answers 503 instead of opening to anyone, unless you set `MIRADHANA_ALLOW_OPEN=true` (for a private network only).

### Environment variables

| Variable | What |
| --- | --- |
| `MIRADHANA_MODULES` | comma-separated module keys, e.g. `overview,plan,insights`. Default: all |
| `MIRADHANA_DATA_SOURCES` | comma-separated source keys (`demo`, `manual`, `kite`, `kite-mcp`, `indmoney-mcp`, `upstox-mcp`, `fyers-mcp`, `dhan-mcp`), `all` or `none`. Default: `demo,manual,kite-mcp,indmoney-mcp,upstox-mcp,fyers-mcp,dhan-mcp` |
| `MIRADHANA_DATA_DIR` | folder for the built-in database. Default: in memory |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | use Supabase Postgres instead of the built-in database. Server-only |
| `MIRADHANA_DATABASE_URL` | your own Postgres, MySQL, MariaDB or SQLite file by connection string, instead of Supabase's API or the built-in database. An owner can also save one in Settings → Database |
| `MIRADHANA_SQLITE_DIR` | the folder SQLite files are kept in, for `sqlite:miradhana.db`. Default `.miradhana-sqlite` in the app's folder; needs Node.js 22.13+ |
| `MIRADHANA_DATABASE_CA` | the CA certificate (PEM) for that server, when it doesn't use a public one (Supabase) |
| `MIRADHANA_SECRETS_DIR` | folder for the encrypted connection saved in Settings. Default: `.miradhana-secrets` |
| `MIRADHANA_ENCRYPTION_KEY_PREVIOUS` | earlier encryption keys, comma-separated, while you change the key |
| `AUTH_SECRET` | session secret: `openssl rand -base64 33` |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | a Google OAuth client (Web application), redirect URI `https://<your-domain>/api/auth/callback/google` |
| `MIRADHANA_OWNER_EMAILS` | owner accounts, comma-separated; owners invite others in Settings → Account → People |
| `MIRADHANA_SHARED_DATABASE` | `true` keeps invited people's data in the install's database. Default: each invited person connects a database of their own |
| `MIRADHANA_ENCRYPTION_KEY` | 32 random bytes, base64, for broker secrets and the saved database connection |
| `MIRADHANA_ALLOW_OPEN` | `true` to allow Supabase without sign-in (private networks only) |
| `KITE_MCP_URL` | a self-hosted Kite MCP server instead of `https://mcp.kite.trade` |
| `INDMONEY_MCP_URL` | another INDmoney MCP address instead of `https://mcp.indmoney.com/mcp` |
| `UPSTOX_MCP_URL`, `FYERS_MCP_URL`, `DHAN_MCP_URL` | other MCP addresses instead of `https://mcp.upstox.com/mcp`, `https://mcp.fyers.in/mcp` and `https://mcp.dhan.co/mcp` |
| `MFAPI_URL` | fund NAV data source instead of `https://api.mfapi.in` |
| `MIRADHANA_ASK_ENGINE` | `local` lets people type their own questions in Ask, answered by a model in Ollama. Default: `builtin`, suggested questions only |
| `MIRADHANA_ASK_MODEL` | the Ollama model, e.g. `qwen3:14b`. Default: `qwen3:8b` |
| `MIRADHANA_OLLAMA_URL` | where Ollama listens: this machine or a private network only. Default: `http://127.0.0.1:11434` |
| `DATABASE_URL` | only for `npm run db:migrate`; the app doesn't read it |

Copy `.env.example` to `.env.local` and uncomment what you need. **Setup check** (`/setup`, from the account menu) lists what is on, what's half-configured and how to fix it, without showing values.

## Examples

```bash
# Just the SIP planner and insights, from your own CSV, kept on disk
MIRADHANA_MODULES=overview,plan,insights MIRADHANA_DATA_SOURCES=manual \
MIRADHANA_DATA_DIR=.miradhana-data npm run dev

# Everything, live from Kite quick connect, on your laptop
MIRADHANA_DATA_SOURCES=manual,kite-mcp MIRADHANA_DATA_DIR=.miradhana-data \
MIRADHANA_ENCRYPTION_KEY=$(openssl rand -base64 32) npm run dev
```

## Self-hosting

Step by step: **[docs/self-hosting.md](docs/self-hosting.md)**.

### On your own machine or server

```bash
npm install
npm run build
MIRADHANA_DATA_DIR=/var/lib/miradhana MIRADHANA_DATA_SOURCES=manual npm start   # port 3000
```

The built-in database needs no setup. Put it behind HTTPS (Caddy, nginx) and add Google sign-in before exposing it beyond your network.

### On Vercel (with Supabase)

Serverless functions don't keep files, so a deployment needs a hosted database:

1. Push this repo to your GitHub account and create a Supabase project.
2. Apply the migrations: `DATABASE_URL=<Supabase connection string> npm run db:migrate` (re-run after updates; applied files are skipped).
3. Create a Google OAuth client with redirect URI `https://<your-domain>/api/auth/callback/google`.
4. Import the repo in Vercel (`vercel.json` pins the framework to Next.js, so there are no build settings to change) and set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `MIRADHANA_OWNER_EMAILS`, `MIRADHANA_ENCRYPTION_KEY` and `MIRADHANA_DATA_SOURCES` (e.g. `manual,kite-mcp`). Vercel's Supabase integration sets `NEXT_PUBLIC_SUPABASE_URL`, which also works.
5. Deploy, sign in with an owner email and open **Setup check** from the account menu.

A Vercel deployment with no database also works as a public demo: set `MIRADHANA_DATA_SOURCES=demo` and it runs the made-up demo in memory on each serverless instance (data doesn't persist, and visitors share it). The main address is always the landing page. With Google sign-in on, the same site serves both: your own data at `/overview`, behind sign-in, and the demo at `/demo/overview`, as long as `demo` is among the sources.

| Migration | Adds |
| --- | --- |
| `0001_finance_history.sql` | members, Kite connections, snapshots, money in/out, SIPs and SIP changes, synced settings with history, `ingest_snapshot()` |
| `0002_kite_mcp.sql` | quick-connect OAuth client and tokens |
| `0003_mf_orders.sql` | fund orders, for SIP history by financial year |
| `0004_budget.sql` | monthly budget: recurring items and amounts, one-month extras, month salary and opening balance, statement lines, category rules |
| `0005_platform.sql` | `schema_migrations`, `audit_log` (Settings → Account → Activity), `error_reports` (shown in `/setup`) |
| `0006_stock_trades.sql` | trades from an equity tradebook import |
| `0007_kite_sync_tokens.sql` | the hashed Kite sync token for `POST /api/portfolio/ingest` |
| `0008_budget_setup.sql` | fixed monthly salary from a month onward, groups of fixed costs |
| `0009_mf_swp_stp.sql` | SWP and STP plans and the redemptions and switches recorded from Coin or by hand |
| `0010_brokers.sql` | which broker each holding sits at, broker connections with encrypted tokens |
| `0011_settings_audit.sql` | activity log entries for database and encryption changes |
| `0012_person_databases.sql` | each invited person's encrypted connection to their own database |
| `0013_server_access.sql` | access to every table for the server's key, which new Supabase projects no longer give by themselves |

Every table has row-level security on with no policies, so only the server's service role key can read or write, always for the signed-in user. Full schema: [docs/database/schema.md](docs/database/schema.md).

## How projections work

- Projections **start from the money put in** per category (equity / debt / gold), not current market value.
- Arbitrage funds count as **debt**.
- Every SIP steps up yearly by the rate set in Plan (a fund's own Fine-tune rate where set); returns by fund type come from Plan → Fine-tune and inflation from Insights.

Projections are not advice: returns are smooth averages compounded monthly, and taxes and exit loads aren't modelled. Method: [docs/reference/projections.md](docs/reference/projections.md). The tax view uses India's FY 2026-27 rules and says so on screen.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run build && npm start` | develop / production build |
| `npm run lint` | TypeScript + ESLint (zero warnings) |
| `npm run knip` | unused files, exports and dependencies |
| `npm run unused:css` | CSS classes in `globals.css` that nothing uses |
| `npm test` | unit tests for every pure module in `src/lib` (finance, SIP planner, SIP history, SWP/STP, stocks, budget, tax, modules, CSV import, the built-in database and demo seed, platform) |
| `npm run verify` | builds, starts the app in demo mode and opens every page at desktop and phone width (needs Python Playwright) |
| `npm run db:migrate` | applies `supabase/migrations/*.sql` to the Postgres in `DATABASE_URL` (`-- --dry-run`, `-- --mark-applied[=0004]`) |
| `npm run db:fake` | the built-in database with demo data behind a Supabase-compatible API on port 54321 |
| `npm run docs:schema` | regenerates [docs/database/schema.md](docs/database/schema.md) from the migrations |

## Adding a module

1. Add it to `MODULES` in [`src/lib/modules.ts`](src/lib/modules.ts): key, label, route, description, what it needs and the API prefixes it owns (the middleware gates them).
2. Create `src/app/<route>/page.tsx` (use `ModulePage`), with logic as pure, tested functions in `src/lib/` and UI in `src/components/`.
3. Add an icon in `src/components/Nav.tsx`.
4. Update [docs/reference/architecture.md](docs/reference/architecture.md), [docs/reference/api.md](docs/reference/api.md) and [docs/planning/features.md](docs/planning/features.md) ([how a feature goes from planned to done](docs/planning/features.md#plan-a-new-feature)).

A new data source works the same way in [`src/lib/dataSources.ts`](src/lib/dataSources.ts).

## More

- Features, done and planned: [docs/planning/features.md](docs/planning/features.md) · longer plan: [docs/planning/roadmap.md](docs/planning/roadmap.md) · architecture with diagrams: [docs/reference/architecture.md](docs/reference/architecture.md) · API: [docs/reference/api.md](docs/reference/api.md) · design system: [DESIGN.md](DESIGN.md) · decisions: [docs/decisions](docs/decisions/README.md) · how to contribute: [CONTRIBUTING.md](CONTRIBUTING.md)
- Stack: Next.js 15 (App Router), React 19, TypeScript, Zustand, Recharts, Postgres (PGlite built in, Supabase or your own database), Auth.js (Google).
- On a phone: open it in Safari or Chrome and add it to the home screen; the UI uses a tab bar and safe areas.
- Trademarks: Zerodha, Kite, Groww, INDmoney, Upstox, FYERS, Dhan, Angel One, CAMS and KFintech are trademarks of their owners. Their names and logos appear only to say which broker you connect to, and aren't covered by Miradhana's MIT licence.
