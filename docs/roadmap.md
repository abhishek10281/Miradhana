# Miradhana roadmap: fund data, optimizer and Order Assistant (phases 3–8)

Status: **plan, nothing here is built yet.** Written 16 December 2026 from the
owner's product brief and carried over when Miradhana was split out as its own
app. Phases 1 (Plan refinement) and 2 (reverse SIP simulator) are shipped in
Plan; this document starts where they stop. Branch names and migration numbers
below are proposals.

The brief's principle stays the frame: Miradhana is the investment intelligence
layer, Zerodha is the broker. The optimizer proposes, the owner approves, and
nothing reaches the broker without that approval.

**Contents:** [Summary](#summary) · [Scaling first](#scaling-first) ·
[Projection basis](#projection-basis-returns-once-a-year-or-monthly) ·
[Phase 3](#phase-3-mutual-fund-data-infrastructure) ·
[Phase 4](#phase-4-fund-discovery-and-screening) ·
[Phase 5](#phase-5-portfolio-optimizer) ·
[Phase 6](#phase-6-scenarios-and-stress-tests) ·
[Phase 7](#phase-7-saved-plans-and-tracking) ·
[Phase 8](#phase-8-kite-order-assistant-and-prompt-generator) ·
[Order and pull requests](#dependency-order-and-pull-requests) ·
[Open questions](#open-questions-for-the-owner) ·
[Not verified](#what-could-not-be-verified)

## Summary

- **The whole fund universe does not fit the free Supabase database.** The
  full daily NAV history since April 2006 is about 38 million rows
  ([Tigzig catalogue](https://api.tigzig.com/downloads/mf): 37,970,949 rows,
  38,627 schemes). Measured on Postgres, that is about **2.5–2.9 GB** with its
  primary key, against Supabase Free's **500 MB**
  ([pricing](https://supabase.com/pricing)).
- **Recommended path:** keep personal data where it is (Supabase Free) and put
  the public fund data in **its own Postgres database** behind a new
  `FUND_DATABASE_URL`. Host it free on an **Oracle Cloud Always Free** VM
  (200 GB of block storage). If the owner would rather not run a server, the
  cheapest paid step is **Neon Launch at roughly $4–7 a month** (an estimate,
  usage-billed). If he wants one managed database with backups, it's
  **Supabase Pro at $25 a month**, which holds everything. See
  [decision 0009](decisions/0009-fund-data-database.md) (Proposed).
- **The optimizer** is a separate Python service (FastAPI, NumPy, Pandas,
  SciPy, CVXPY). This reverses part of
  [decision 0007](decisions/0007-next-js-only.md), so it needs
  [decision 0008](decisions/0008-python-optimizer-service.md) (Proposed). The
  best free host is a **Vercel Service** in the same project (beta, private
  binding, no public route); fallbacks are the Oracle VM next to the fund
  data, or Render's free tier.
- **Kite cannot place mutual fund orders or change SIPs today**, through Kite
  Connect or the hosted Kite MCP (checked 16 December 2026, details in
  [phase 8](#what-kite-exposes-today)). So the Order Assistant ships as the
  **Prompt Generator and verification** path, with direct execution reported
  as "unavailable" by the capability check until Zerodha adds tools.

## Scaling first

Everything in phases 3–6 depends on fund data being in a database Miradhana
owns. This section decides where that lives, what runs the jobs, and where
the Python service runs, before any phase starts.

### How big the data is

| Item | Figure | Source |
| --- | --- | --- |
| Schemes ever listed by AMFI (all plans and options, incl. matured) | 38,627 | [Tigzig `nav_latest`](https://api.tigzig.com/downloads/mf), 15 Dec 2026 |
| Schemes with current details (open, with TER, riskometer, etc.) | 11,547 | [Tigzig `scheme_details_latest`](https://api.tigzig.com/downloads/mf) |
| Funds (one fund = all its plans and options) | 1,965 (June 2026) | [Cafemutual / AMFI data](https://cafemutual.com/news/industry/38953-mutual-funds-now-offer-nearly-2000-schemes-passive-funds-account-for-one-third-of-the-shelf) |
| Daily NAV rows, April 2006 to today | 37,970,949 | [Tigzig `nav_history`](https://api.tigzig.com/downloads/mf) |
| Today's NAVAll.txt | 1,540,687 characters | [AMFI NAVAll.txt](https://portal.amfiindia.com/spages/NAVAll.txt), 16 Dec 2026 |
| New NAV rows per day | about 6,000 to 14,000 (estimate) | 6,000+ per [Mutual_Fund_Data via Multibagg](https://www.multibagg.ai/market-pulse/articles/open-source-mf-data-tools-cmpibjjtyqhw3lo0jeh11lck2); up to ~14,000 if every line of NAVAll.txt (~110 characters each) is kept. The first sync job will log the real count. |
| Same history as compressed Parquet | ~180 MB | [Tigzig](https://api.tigzig.com/downloads/mf) |

**Postgres size, measured.** Inserting 1 million synthetic NAV rows into
Postgres (PGlite 0.6.3, a 32-bit WebAssembly build of Postgres) and reading
`pg_total_relation_size` after `vacuum` gave the figures below. A 64-bit
server aligns rows to 8 bytes instead of 4, which by the tuple layout adds
about 8 bytes a row (calculated, not measured), so the right-hand column gives
both.

| Layout | Bytes per row (table + primary key), measured | 38 M rows (32-bit measured – 64-bit calculated) |
| --- | --- | --- |
| `scheme_code int, nav_date date, nav numeric(18,6)`, primary key `(scheme_code, nav_date)` | 66.8 | **~2.5–2.9 GB** |
| Same plus `source_id smallint, ingested_at timestamptz` | 82.8 | ~3.1–3.5 GB |

So the plan keeps per-row columns to the minimum and records the source and
load time per batch in `mf_ingestion_jobs` instead (saves about 0.6 GB). With
yearly growth of roughly 0.15–0.25 GB (estimate from the daily rows above),
metadata, monthly holdings and computed metrics, **budget 4 GB for year one**.

Keeping only recent years in Postgres does not rescue the free tier either:
three years of daily NAVs is roughly 10 million rows, about 0.7 GB (estimate),
still above 500 MB. The owner chose the whole universe anyway.

### Where the fund data lives

Miradhana reads the database today through `supabase-js` (PostgREST) with the
service role key, in 21 files under `src/lib`. Any host that isn't Supabase
needs a plain Postgres driver for the tables it holds. The plan uses that as
a seam: **fund data is public market data and gets its own database and its
own server-only module** (`src/lib/fundDb.ts`, using the `postgres` package
already in devDependencies). Personal data (Kite tokens, snapshots, plans,
orders, budget, health) stays in Supabase, untouched.

| Option | Free limit | Paid step | Fits 4 GB? | Work for Miradhana | Verdict |
| --- | --- | --- | --- | --- | --- |
| Supabase Free | 500 MB per project, pauses after a week idle ([pricing](https://supabase.com/pricing)) | Pro $25/month, 8 GB disk included, then $0.125/GB, daily backups for 7 days | Free: no. Pro: yes | None: same client | Paid fallback if one managed database is wanted |
| Neon | Free: 1 GB per project, 100 CU-hours per project, scales to zero after 5 minutes ([pricing](https://neon.com/pricing)) | Launch: no minimum, $0.35/GB-month storage, $0.106/CU-hour | Free: no. Launch: yes | `fundDb.ts` driver (same as any plain Postgres) | **Cheapest paid step** for the fund database |
| Oracle Cloud Always Free VM + Postgres 16 | 2 OCPUs and 12 GB RAM (Ampere A1), 200 GB block storage, 10 TB/month out ([Oracle docs](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)) | none needed | Yes | `fundDb.ts` driver, plus running the server (patches, backups, TLS) | **Recommended free option** |
| Vercel Postgres | Offered through Vercel's marketplace providers such as Neon (not re-checked here) | provider's prices | as the provider | as Neon | No advantage over going to Neon directly |
| Cloudflare D1 | SQLite, 500 MB per database, 5 GB per account ([limits](https://developers.cloudflare.com/d1/platform/limits/)) | 10 GB per database on Workers Paid | No (free) | Not Postgres: a second SQL dialect | Rejected |
| Turso | SQLite, 5 GB, 10 M rows written/month ([pricing](https://turso.tech/pricing)) | $4.99/month, 9 GB | Storage yes; the 38 M-row backfill alone exceeds 10 M writes | Not Postgres | Rejected |
| Render Postgres free | 1 GB, deleted 30 days after creation ([docs](https://render.com/docs/free)) | — | No | — | Rejected |
| Cloudflare R2 (object storage, not a database) | 10 GB-month, 1 M writes and 10 M reads a month, no egress fees ([pricing](https://developers.cloudflare.com/r2/pricing/)) | $0.0185/GB-month from 1 Jan 2027 | 180 MB Parquet: yes | Files only | **Use for archives and backups**, not queries |

**Oracle's catches, stated plainly.** Oracle may reclaim an Always Free VM
that is idle for 7 days (95th-percentile CPU, network and, on A1, memory all
under 20%) ([Oracle docs](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)),
and may suspend an account idle for 30 days
([Oracle free tier FAQ](https://www.oracle.com/cloud/free/)). A daily NAV
sync and the optimizer running on the same VM may or may not count as
"not idle"; that can't be known in advance. Mitigations: nightly
`pg_dump` to R2 (free, ~200–300 MB compressed, estimate), a documented
rebuild from the Parquet archive, and Neon Launch as the drop-in fallback
(same `FUND_DATABASE_URL`, no code change). Because the VM holds only
public data, a breach exposes nothing personal.

### Scheduled jobs

| Runner | Free limits | Fits |
| --- | --- | --- |
| Vercel Cron (Hobby) | 100 jobs per project, **once a day at most**, fires anywhere in the hour ([docs](https://vercel.com/docs/cron-jobs/usage-and-pricing)); functions run up to **300 s** with 2 GB ([limits](https://vercel.com/docs/functions/limitations)) | Daily scheme master and NAV sync (a 1.5 MB file, ~14,000 upserts) |
| GitHub Actions (private repo) | $12 of included compute a month on GitHub Free, Linux 2-core at $0.006/minute, i.e. about 2,000 minutes ([billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)); schedules every 5 minutes at the shortest, can be delayed or dropped at busy times ([events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)) | One-off backfill (manual run), monthly AUM, TER, riskometer and holdings jobs, nightly metrics |
| Supabase Cron (pg_cron) + Edge Functions | Edge Functions: 256 MB, 150 s wall clock on Free, 2 s CPU ([limits](https://supabase.com/docs/guides/functions/limits)); Cron recommends jobs under 10 minutes ([docs](https://supabase.com/docs/guides/cron)) | Not used: the fund data won't be in Supabase on the recommended path |
| Cloudflare Workers Cron | 5 cron triggers per account, **10 ms CPU** per run, 128 MB ([limits](https://developers.cloudflare.com/workers/platform/limits/)) | Too little CPU to parse NAVAll.txt; rejected |
| systemd timer on the Oracle VM | no limit | Possible, but jobs on the VM die with the VM; keep them in the repo instead |

**Choice:** the **daily NAV sync runs as a Vercel cron** calling a Next.js
route (TypeScript, as today), scheduled at 23:30 UTC (05:00 IST) so the
previous day's NAVs are out, with a second catch-up run at 03:30 UTC (09:00 IST).
**Everything heavier runs in GitHub Actions**: the backfill (manual
`workflow_dispatch`), the monthly metadata jobs, and the nightly metrics
job. Estimated use: about 2–3 minutes a night for metrics plus 10–20 minutes a
month for metadata, well inside the included minutes. The backfill is a
one-off that loads 38 M rows; its run time must be measured.

### Python service for the optimizer

| Host | Free tier | Cold start / sleep | Memory | Verdict |
| --- | --- | --- | --- | --- |
| Vercel Services (Python) | Beta on all plans ([docs](https://vercel.com/docs/services)); private bindings, no public route needed | Not published; measure | 2 GB / 1 vCPU on Hobby, 300 s, 500 MB bundle ([limits](https://vercel.com/docs/functions/limitations)) | **Best free choice**: same project and deploy, private by default |
| Oracle VM (next to the fund database) | Always Free | None (always on) | Shares 12 GB | **Free fallback**, also keeps the VM busy |
| Render free web service | 750 hours/month | Sleeps after 15 minutes, ~1 minute to wake ([docs](https://render.com/docs/free)) | 512 MB ([pricing](https://render.com/pricing)) | Fallback; cold start hurts |
| Koyeb free instance | One per organization, Frankfurt or Washington | Sleeps after 1 hour idle | 512 MB, 0.1 vCPU ([docs](https://www.koyeb.com/docs/reference/instances)) | Too little CPU for CVXPY |
| Google Cloud Run | 180,000 vCPU-s, 360,000 GiB-s, 2 M requests a month ([pricing](https://cloud.google.com/run/pricing)) | Scales to zero; not published | configurable | Works, but needs a Google Cloud billing account |
| Railway | Free: $5 credits a month, 0.5 GB RAM per service, sleeps when idle ([pricing](https://railway.com/pricing)) | wakes on request | 0.5 GB | Possible; credit-limited |
| Hugging Face Spaces | Docker Spaces now need a paid plan to create ([docs](https://huggingface.co/docs/hub/spaces-overview)) | — | — | Rejected |
| Fly.io | No general free allowance; shared-cpu-1x 1 GB is $5.70/month ([pricing](https://fly.io/docs/about/pricing/)) | auto-stop possible | 1 GB | **Cheapest paid fallback** with enough memory |

Whether NumPy, Pandas, SciPy and CVXPY with its solvers fit Vercel's 500 MB
Python bundle has to be measured in the first optimizer pull request; large
functions (up to 5 GB, beta) exist if not. The model is kept small enough for
any of these hosts: the optimizer works on at most ~150 pre-screened funds, so
the covariance matrix is tiny.

**Authentication between Next.js and the service.** Reuse the scheme from
[decision 0006](decisions/0006-python-backend.md) (code on
`backup/python-backend`): Next.js checks the session, then signs each call with
HMAC-SHA256 over timestamp, method, path and the SHA-256 of the body, with a
secret only the two sides hold (`OPTIMIZER_SIGNING_SECRET`). The service
rejects anything unsigned or older than 5 minutes. It receives a pseudonymous
user hash, never an email, Kite token or account number, stores nothing, and
reads fund data with a read-only database role.

### Monthly cost

| Piece | Free path | Cheapest paid step | One managed database |
| --- | --- | --- | --- |
| Next.js app | Vercel Hobby, $0 | $0 | $0 |
| Personal data | Supabase Free, $0 | Supabase Free, $0 | **Supabase Pro, $25** (holds both) |
| Fund data | Oracle Always Free VM, $0 | **Neon Launch, ~$4–7** (estimate: ~4 GB × $0.35 ≈ $1.40 storage, plus 25–50 CU-hours × $0.106 ≈ $2.65–5.30 compute, depending on how long it stays awake) | included above |
| Optimizer | Vercel Service (beta) or the Oracle VM, $0 | $0, or Fly 1 GB $5.70 if no free host works | $0 or $5.70 |
| Jobs | Vercel Cron + GitHub Actions included minutes, $0 | $0 | $0 |
| Archives and backups | R2 free tier, $0 | $0 | $0 |
| **Total** | **$0** | **~$4–7** (up to ~$13 with Fly) | **$25** (up to ~$31) |

Prices in US dollars as published on 15–16 December 2026; none include tax.

### Migration path from today's Supabase Free project

1. **No move of existing data.** Supabase Free keeps every personal table. The
   free project's 500 MB is only used by personal data, which is small.
2. **Add the fund database** (Oracle VM or Neon) and set
   `FUND_DATABASE_URL` (writer, for jobs) and `FUND_DATABASE_READ_URL`
   (read-only role, for the app and the optimizer) in Vercel.
3. **Fund migrations** go in a new folder, `db/fund-migrations/`, applied by
   the existing runner: `npm run db:migrate -- --database fund`. Same rules as
   today: re-runnable, plain Postgres, recorded in that database's own
   `schema_migrations`. No RLS is needed (no personal rows) but the app's role
   is read-only.
4. **Backfill once** from an archive, then switch on the daily sync.
5. **Move `/api/finance/fund-data` off mfapi.in** to the fund database, keeping
   mfapi.in as the fallback when the database is not configured, so
   self-hosters without it lose nothing.
6. **If the owner later wants one database**, upgrade the Supabase project to
   Pro and point `FUND_DATABASE_URL` at it (Supabase is Postgres; the fund
   module uses a plain driver, so this is a configuration change plus a
   `pg_dump`/`pg_restore`).

### What changes in CI and self-hosting

- **CI, database job:** also applies `db/fund-migrations/` to a second fresh
  Postgres, twice (the second run must apply nothing).
- **CI, new Python job:** for `services/optimizer/`: lint (ruff), type check,
  `pytest`, including the shared projection test cases and a signing contract
  test against the TypeScript signer.
- **End-to-end tests:** `npm run db:fake` gains a small fund-data fixture
  (about 30 real schemes, 5 years, public data) and a stub optimizer, so every
  new Plan section is screenshotted at desktop and 390 px.
- **`npm run verify`** starts the stub optimizer too.
- **Self-hosting:** every new piece is optional, as Kite is today. Without
  `FUND_DATABASE_URL`, Fund Discovery and the optimizer say what is missing
  and the rest of Miradhana works. `docs/self-hosting.md` gets a Docker Compose
  file (Postgres + optimizer) and an Oracle VM runbook. `/setup` lists the new
  variables.
- **New environment variables:** `FUND_DATABASE_URL`, `FUND_DATABASE_READ_URL`,
  `OPTIMIZER_URL` (set by the Vercel binding when it's a Service),
  `OPTIMIZER_SIGNING_SECRET`, `CRON_SECRET` (Vercel sends it to cron routes).

### Target architecture

```mermaid
flowchart LR
  user([Browser / iPhone app])

  subgraph vercel["Vercel project"]
    next["Next.js 15<br/>pages + API routes<br/>(requireUser)"]
    cron["Vercel Cron<br/>daily NAV sync"]
    opt["Optimizer service<br/>FastAPI · NumPy · Pandas · SciPy · CVXPY<br/>(private binding, HMAC-signed calls)"]
  end

  personal[("Supabase Postgres (Free)<br/>personal data: snapshots, orders,<br/>plans, optimizations, execution log")]
  funddb[("Fund database (Postgres 16)<br/>Oracle Always Free VM,<br/>or Neon Launch<br/>public data only")]
  r2[("Cloudflare R2<br/>Parquet archive + nightly dumps")]
  gha["GitHub Actions<br/>backfill · monthly metadata ·<br/>nightly metrics"]
  amfi["AMFI<br/>NAVAll.txt, TER, AUM"]
  amc["AMC monthly portfolio<br/>disclosures"]
  aux["Tigzig / historical-mf-data<br/>(backfill, scheme details)"]
  kite["Kite Connect (own app)<br/>Kite MCP (quick connect)<br/>read-only"]

  user --> next
  next --> personal
  next -->|read-only role| funddb
  next -->|signed request| opt
  opt -->|read-only role| funddb
  cron --> next
  next -->|NAV sync writes| funddb
  gha --> funddb
  gha --> r2
  amfi --> next
  amfi --> gha
  amc --> gha
  aux --> gha
  next --> kite
```

## Projection basis: returns once a year or monthly

The owner wants a switch between **returns credited once a year (default)**,
which is how Plan works today (`growWithReturns` in `src/lib/sipPlan.ts`),
and **monthly compounding**, which the brief asks for in phase 2.

- One synced setting, `projectionCompounding: "yearly" | "monthly"`, default
  `"yearly"`, in the zustand store and `SYNC_KEYS`.
- **Monthly** uses the effective monthly rate `(1 + r)^(1/12) − 1`, so a lump
  sum grows by exactly `r` a year either way; only the timing of SIP returns
  differs. Each SIP instalment is invested at the start of its month and earns
  from that month. Both rules are written on screen under the chart.
- Every projection in phases 5–7 (optimizer output, scenarios, saved plans,
  progress tracking) takes the same setting, so numbers never disagree between
  sections.
- The Python service must reproduce the TypeScript projection exactly: a
  shared file of test cases (`scripts/fixtures/projection-cases.json`) runs in
  both test suites.
- If phases 1–2 ship the switch, later phases just use it; if not, it is the
  first pull request of phase 5 (owner: `finance`, which owns `src/lib/sim.ts`).

## Phase 3: Mutual fund data infrastructure

**Goal.** Every Indian mutual fund scheme, with daily NAVs since April 2006
and the metadata needed to judge it, in Miradhana's own Postgres, refreshed on a
schedule, with freshness visible and outside failures contained.

**Owner.** `finance-mf` (tables, parsers, APIs, UI), with `platform` for the
database connection, migration runner, CI and cron wiring.

### Data sources

| Source | What | Cost | Limits | History | Terms | Freshness | Role in Miradhana |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [AMFI NAVAll.txt](https://portal.amfiindia.com/spages/NAVAll.txt) | Latest NAV of every scheme, with ISINs, plan and option | Free | Not published | Latest day only | [AMFI terms](https://www.amfiindia.com/terms-of-use) not checked for reuse | Daily | **Source of truth for the daily sync and scheme master** |
| [AMFI NAV history](https://www.amfiindia.com/net-asset-value/nav-history) | NAV for a period or a date | Free | Not published | Not stated on the page | As above | Daily | Spot checks of the backfill |
| [AMFI TER page](https://www.amfiindia.com/ter-of-mf-schemes) | Expense ratios by year, month, fund type, category and fund house | Free | Not published | Selectable by financial year | As above | Monthly (daily changes are published by AMCs) | Expense ratio refresh (form-based; parser needed) |
| [historical-mf-data](https://github.com/captn3m0/historical-mf-data) | AMFI's history mirrored unchanged as SQLite | Free | GitHub release downloads | Not stated in README | **MIT licence** | Automated releases | **Preferred backfill** (clear licence) |
| [Tigzig MF API and downloads](https://www.tigzig.com/apis/mf-nav) | NAV history since April 2006 (37.97 M rows), scheme details (TER, riskometer, benchmark, managers), daily AUM since Feb 2019, holdings from AMC disclosures | Free, no key | 300 requests/minute; whole-file downloads 60/minute, 500/day | April 2006 | "Provided as is"; **commercial use not stated** | 3 times a day | Backfill alternative and the **first source of scheme details**; checked against AMFI |
| [mfapi.in](https://www.mfapi.in/docs/) | NAV history per scheme, search, latest | Free, no key | "Rate limiting" with no numbers | "5+ years" | Not stated on the page | Updated 6 times a day | Today's source; becomes the fallback |
| MFNAV | — | — | — | — | — | — | No official site or API documentation found; **not used** |
| [mf.captnemo.in](https://mf.captnemo.in/) | NAV by ISIN | Free | Not stated | Not stated | "Accuracy not guaranteed" | Not stated | Not needed |
| AMC monthly portfolio disclosures | Holdings per fund each month-end (fortnightly for some debt funds) | Free | Each AMC's site; Excel formats differ | Years, per AMC | Public disclosure | Monthly | **Holdings, sectors, overlap** (hardest ingest) |
| SEBI | Rules for TER, riskometer and portfolio disclosure ([riskometer circular summary](https://www.caclubindia.com/notice_circulars/sebi-disclosure-of-risk-o-meter-of-scheme-benchmark-and-portfolio-details-to-the-investors-10698.asp)); industry statistics | Free | — | — | — | Monthly | Reference, not a data feed |

**How hard each metadata item is to ingest.**

| Item | Where from | Difficulty |
| --- | --- | --- |
| Scheme master, ISINs, plan, option | AMFI NAVAll.txt (one text file) | Easy |
| Expense ratio (TER) | AMFI TER page (form), Tigzig scheme details | Medium: a form-driven page, no documented download |
| AUM | AMFI scheme-wise AUM disclosures; Tigzig `fund_aum_daily` (2.49 M rows since Feb 2019) | Medium |
| Riskometer | AMC disclosures and factsheets; Tigzig scheme details | Hard from AMCs (about 50 sites), easy from Tigzig |
| Fund managers, benchmark | Factsheets / SID; Tigzig scheme details | Hard from AMCs, easy from Tigzig |
| Portfolio holdings | AMC monthly Excel files; Tigzig holdings (26,005 rows, 14 month-ends to Nov 2026, so not the whole universe yet) | **Hardest**: one parser per AMC format, ISIN clean-up |
| Benchmark index values (TRI) | Index providers (NSE Indices and others) | Not researched here: see open questions |

**Rule:** official files win. A third-party value is stored with its source
and replaced when an official one arrives; disagreements beyond a tolerance go
to `mf_data_quality_logs`.

### Data model (fund database)

Tables from the brief, adjusted. `scheme_code` is AMFI's code. A "fund"
(`fund_id`) groups the plans and options of one portfolio, because holdings,
managers and AUM belong to the fund, not to each plan.

| Table | Key | Main columns | Notes |
| --- | --- | --- | --- |
| `mf_schemes` | `scheme_code` | `fund_id`, `amc`, `name`, `sebi_category`, `asset_class`, `plan` (direct/regular), `option` (growth/idcw), `structure` (open/close/interval), `launched_on`, `closed_on`, `benchmark_id`, `source_id`, `updated_at` | Matured schemes kept, flagged |
| `mf_scheme_identifiers` | `(kind, value, valid_from)` | `scheme_code`, `kind` (isin_growth, isin_reinvest, kite_symbol, mfapi_code), `valid_to` | ISINs change on mergers; history kept |
| `mf_nav_history` | `(scheme_code, nav_date)` | `nav numeric(18,6)` | Three columns only (about 67–75 bytes a row); source and load time live in `mf_ingestion_jobs` |
| `mf_nav_latest` | `scheme_code` | `nav`, `nav_date`, `job_id` | Small table for fast "latest NAV" reads |
| `mf_scheme_aum` | `(fund_id, period)` | `aum`, `aum_kind` (month-end, average), `source_id`, `as_of` | |
| `mf_expense_ratios` | `(scheme_code, effective_on)` | `ter`, `source_id` | Direct and Regular differ |
| `mf_riskometer_history` | `(fund_id, as_of)` | `level` (low … very high), `source_id` | |
| `mf_portfolio_holdings` | `(fund_id, month_end, isin)` | `security_name`, `asset_class`, `sector`, `weight_pct`, `market_value`, `quantity`, `source_id` | |
| `mf_sector_allocations` | `(fund_id, month_end, sector)` | `weight_pct` | Derived from holdings by the same job |
| `mf_fund_managers` | `(fund_id, manager, from_date)` | `to_date`, `source_id` | Tenure for screening |
| `mf_benchmarks` | `benchmark_id` | `name`, `provider`, `is_tri` | |
| `mf_benchmark_values` | `(benchmark_id, value_date)` | `value` | Added to the brief's list; needed for benchmark-relative returns |
| `mf_data_sources` | `source_id` | `name`, `url`, `kind` (official, third party), `licence_note` | |
| `mf_ingestion_jobs` | `job_id` | `job` (nav_daily, backfill, aum, ter, riskometer, holdings, metrics), `source_id`, `started_at`, `finished_at`, `status`, `rows_read`, `rows_written`, `data_as_of`, `error` | Drives "data as of" in the UI |
| `mf_data_quality_logs` | `id` | `job_id`, `scheme_code`, `check`, `detail`, `severity` | NAV jumps, gaps, ISIN "NOTAPP", "N.A." values (known in AMFI data per [historical-mf-data](https://github.com/captn3m0/historical-mf-data)) |

Historical snapshots: every metadata table is keyed by a date, so a value is
added, never overwritten.

### Jobs

| Job | Runs on | When | What |
| --- | --- | --- | --- |
| Scheme master + daily NAV | Vercel Cron → `POST /api/cron/mf-nav-sync` | 23:30 and 03:30 UTC | Download NAVAll.txt, parse, upsert schemes and identifiers, insert new NAVs with `on conflict do nothing`, update `mf_nav_latest`, log the job |
| Historical backfill | GitHub Actions, manual | Once, then on demand | Load the archive (historical-mf-data SQLite, or Tigzig Parquet/CSV) with `COPY` into a staging table, insert into `mf_nav_history` skipping existing rows, spot-check 50 random scheme-days against AMFI, upload the Parquet to R2 |
| Monthly AUM | GitHub Actions | 15th of each month | Latest AUM per fund |
| Expense ratio refresh | GitHub Actions | Monthly | TER per scheme |
| Riskometer refresh | GitHub Actions | Monthly | |
| Holdings refresh | GitHub Actions | Monthly, after disclosures | Phase 3b: start with the AMCs of the owner's funds and shortlist, then widen |
| Factsheet metadata | GitHub Actions | Monthly | Managers, benchmarks |
| Data quality validation | After every job | — | Gaps, jumps over 20% in a day without a split note, duplicate ISINs, stale schemes |
| Nightly backup | GitHub Actions | Daily | `pg_dump` of the fund database to R2 |

```mermaid
sequenceDiagram
  participant C as Vercel Cron (23:30 / 03:30 UTC)
  participant R as POST /api/cron/mf-nav-sync
  participant A as AMFI NAVAll.txt
  participant F as Fund database
  participant Q as mf_data_quality_logs
  C->>R: Authorization: Bearer CRON_SECRET
  R->>F: insert mf_ingestion_jobs (running)
  R->>A: GET NAVAll.txt (timeout 30 s)
  alt AMFI answers
    A-->>R: ~1.5 MB text
    R->>R: parse lines, skip headings and "N.A." values
    R->>F: upsert mf_schemes, mf_scheme_identifiers
    R->>F: insert mf_nav_history on conflict do nothing
    R->>F: upsert mf_nav_latest
    R->>Q: checks (jumps, missing schemes, ISIN problems)
    R->>F: job finished (rows read / written, data as of)
  else AMFI down or slow
    R->>F: job failed (error), nothing else changed
    Note over R,F: the 03:30 run retries; the UI shows the last good "data as of"
  end
```

### APIs (Next.js, documented in `docs/api.md`)

- `GET /api/funds/search?q=&category=&plan=` — schemes by name, ISIN or code.
- `GET /api/funds/[schemeCode]` — scheme, latest NAV, metadata with sources and dates.
- `GET /api/funds/[schemeCode]/nav?from=&to=` — NAV series.
- `GET /api/funds/status` — each job's last success, data as of, and open quality issues.
- `POST /api/cron/mf-nav-sync` — cron only (`CRON_SECRET`), not a user route.

### UI

- Fund detail rows in Overview read from the fund database instead of mfapi.in.
- A "Fund data as of 15 Dec 2026" line wherever fund data appears; amber
  when the last NAV is more than 3 business days old.
- Owners see job status and quality issues in `/setup`.

### Dependencies, risks, effort

- Depends on: the scaling decision (0009) and the fund database existing.
- Risks: AMFI format changes (the parser matches columns by header name and
  fails loudly); third-party terms (Tigzig's commercial terms are not stated);
  holdings formats per AMC; Oracle reclaiming the VM.
- Effort: **L**. About 5 pull requests: database plumbing (S), daily sync (M),
  backfill (M), metadata (M), holdings (L).

### Acceptance criteria (from the brief)

- NAV ingestion is incremental: a second run of the same day writes 0 rows.
- Duplicate records are prevented by primary keys, not by code alone.
- An external source failing leaves Miradhana working: pages show the last good
  data and say when it is from.
- Data freshness is visible on every screen that uses fund data.

## Phase 4: Fund discovery and screening

**Goal.** Search the whole eligible universe (equity, index, hybrid, debt,
arbitrage, gold, silver) and compare funds on more than past returns.

**Owner.** `finance-mf`.

**Scope.**

- Three universes, as the brief asks: existing funds, existing plus
  alternatives in the same categories, the whole market. Default to Direct
  Growth plans of open-ended schemes.
- Metrics per scheme and window (1, 3, 5, 7, 10 years): rolling returns
  (distribution, not a point), SIP returns (XIRR of a monthly SIP),
  benchmark-relative returns, standard deviation, beta, Sharpe and Sortino
  (risk-free rate a setting), maximum drawdown, expense ratio, AUM, top-10
  concentration, manager tenure. Pairwise: stock overlap, sector overlap and
  return correlation.
- Overlap of two funds = sum over stocks of the smaller of the two weights.
- Ranking is never by returns alone: the default sort is a stated blend
  (consistency of rolling returns, downside, cost), and every column can be
  sorted on its own. A fund with less than 3 years of history is shown but
  marked and not ranked.

**Data model.** `mf_scheme_metrics` `(scheme_code, window, as_of)` with the
metrics above, computed nightly by a GitHub Actions job (Python, reusing the
optimizer's library so the numbers match). Pairwise overlap and correlation
are computed on demand for the shortlist, not stored for all pairs (11,547
schemes would be ~67 million pairs).

**APIs.** `GET /api/funds/screen?universe=&categories=&filters=&sort=`,
`POST /api/funds/compare` (up to 10 schemes: overlap, correlation, metrics side
by side).

**UI.** Plan → **Fund Discovery**: filters, a sortable table (two-line
rows on phones), a compare tray for up to 10 funds, an overlap matrix as a
heatmap, and the data-as-of line. Adding a fund to the shortlist feeds the
optimizer.

**Dependencies.** Phase 3 NAVs and metadata; holdings for overlap (phase 3b).

**Risks.** Survivorship bias (merged and closed schemes must stay in the
history); category changes after SEBI's 2017–18 re-categorisation;
benchmark data not yet sourced.

**Effort.** **M**, 2 pull requests (metrics job, Discovery UI).

**Acceptance.** Fund overlap is detected; metrics are reproducible from the
stored NAVs; no screen ranks by trailing return alone.

## Phase 5: Portfolio optimizer

**Goal.** Propose fund weights and monthly SIPs that minimise risk while
meeting the goal's required return, transparently and reproducibly.

**Owner.** A new sub-agent, **`finance-optimizer`** (proposed in
`.claude/agents/`), owning `services/optimizer/`; reviewed by `finance`.
`platform` owns its hosting, signing and CI. Until the owner adds that agent,
`finance` does this work.

**Model.** The brief's starting point, solved with CVXPY:

minimise `wᵀΣw` subject to `Σwᵢ = 1`, `wᵢ ≥ 0`, `wᵀμ ≥ R_required`

- **Σ (risk):** covariance of monthly returns over the last 5–10 years, shrunk
  towards a structured target (Ledoit–Wolf, a short NumPy function) so it is
  stable with ~150 funds.
- **μ (expected return): not the funds' past returns.** Category-level
  assumptions the owner can see and edit (the same rates as Plan's return
  switcher: equity, debt, gold), minus each fund's expense ratio, with at most
  a small, capped adjustment for fund quality. This is how the plan avoids
  return chasing.
- **R_required** comes from the phase 2 goal simulator (the return the goal
  needs at the chosen SIP and horizon). If no allocation reaches it within the
  constraints, the answer says so and gives the extra SIP or the extra time
  needed, using the phase 2 reverse calculation.
- **Constraints**, each a setting per risk profile (Low, Moderate, Aggressive)
  and adjusted by horizon: category bands (equity/debt/gold), maximum weight
  per fund and per AMC, maximum expense ratio, maximum pairwise overlap,
  downside risk (CVaR of monthly returns, a linear constraint), liquidity
  (exclude exit loads or lock-ins beyond the horizon), minimum SIP per fund
  (from the scheme's minimum purchase amount), maximum number of funds
  (solve, drop weights below a threshold, solve again; no integer solver).
- **SIPs:** `Sᵢ = S × wᵢ`, rounded to each fund's allowed multiple; the
  rounding remainder goes to the largest holding so the SIPs still add up to `S`.
- **Out-of-sample check:** walk-forward: fit on data up to a date, hold the
  weights for the next 12 months, repeat across history; report volatility,
  drawdown and return against the current portfolio and an equal-weight
  portfolio. Shown as evidence, not as a promise.

**Modes.** Existing funds, existing plus new, entire market (pre-screened by
phase 4 to ≤ 150 funds before the solver).

**Data model (Supabase, personal).** `optimization_runs`: `user_id`, `id`,
`created_at`, `inputs jsonb` (goal, SIP, profile, constraints, universe,
compounding setting), `model_version`, `fund_data_as_of`, `status`,
`result jsonb` (weights, SIPs, risk contribution, rationale),
`validation jsonb`. Migration `0013` or the next free number.

**Service API (Python, private).** `POST /v1/optimize`, `POST /v1/validate`,
`GET /v1/health`; OpenAPI JSON committed and checked in CI.

**Miradhana API.** `POST /api/finance/optimize` (signs and forwards, saves the
run), `GET /api/finance/optimizations`, `GET /api/finance/optimizations/[id]`.

**UI.** Plan → **Portfolio Optimizer**: inputs (goal from the Goal
Simulator, profile, mode), then per fund: category, allocation bar (never a
pie), SIP, risk contribution, expense ratio and a one-line reason. Assumptions
and the out-of-sample table sit under a closed "How this was worked out".

**Dependencies.** Phases 2, 3 and 4; decision 0008 accepted; the projection
switch.

**Risks.** Bundle size on Vercel (measure first); a solver failing on a badly
conditioned matrix (shrinkage, and a clear error rather than a guess); false
precision (round displayed weights to 1%).

**Effort.** **L**, 3 pull requests: service skeleton with signing and CI (M),
model and validation (L), Optimizer UI (M).

**Acceptance (from the brief).** Constraints are respected (tested per
constraint); allocations sum to 100% and SIPs to the required amount; fund
overlap is detected; results are validated out of sample; historical returns
are not treated as guaranteed (μ never equals trailing returns, and the UI
says so).

## Phase 6: Scenarios and stress tests

**Goal.** Show how plans behave under good, normal and bad conditions, and
only quote odds where the data supports them.

**Owner.** `finance` (owns `src/lib/sim.ts`), with `finance-optimizer` for
the Python simulations.

**Scope.**

- Compare five portfolios: current, optimized, low, moderate, aggressive.
- Three assumption sets (conservative, base, optimistic), visible and editable.
- Stress tests: a 2008-style or 2020-style fall at a chosen year, a slow
  recovery, lower returns for N years, missed contributions (months skipped),
  a goal changing amount or date.
- **Historical rolling windows first** (replay every start month since 2006
  through the plan's horizon), **then Monte Carlo** (block bootstrap of monthly
  returns, so bad months cluster as they do in reality).
- Show median, a downside (10th percentile) and an upside (90th percentile)
  line.
- **When a probability is shown:** Monte Carlo results are labelled as model
  output with their assumptions. Historical "achieved in X% of windows" is
  shown only when there are at least 10 non-overlapping windows of the
  horizon; with data from 2006, that rules it out for horizons over about
  2 years, so long goals show ranges, not odds.

**Data model.** No new table: scenario inputs and results are saved inside
saved plans (phase 7). Monte Carlo runs are recomputed, seeded, so they are
reproducible.

**APIs.** `POST /api/finance/stress-tests` (named to avoid the existing
`/api/finance/scenarios`), forwarding the heavy runs to the optimizer
service's `POST /v1/simulate`.

**UI.** Plan → **Scenario Comparison**: one chart with up to five
plans (data colours from DESIGN.md), a fan for the chosen plan, and a table by
year with the target year marked.

**Dependencies.** Phase 5; the projection switch.

**Effort.** **M**, 2 pull requests.

**Acceptance.** Conservative ≤ base ≤ optimistic in every year; a missed
contribution lowers the corpus by at least that contribution; no probability
shown without the window rule above.

## Phase 7: Saved plans and tracking

**Goal.** Keep plans as versions, follow what actually happens, and export
what to do.

**Owner.** `finance-mf` (Plan tab), with `finance` for the tracking that
reads snapshots and orders.

**Scope.** Save and duplicate plans; compare saved scenarios; actual against
planned SIPs month by month (from `mf_orders` and snapshots, as SIP history
does); progress to target; missed contributions; recommended against actual
allocation; optimization history; broker availability per fund (from Kite's
fund list, phase 8); export instructions (CSV and a printable page).

**Data model (Supabase, personal).**

| Table | Key | Columns |
| --- | --- | --- |
| `saved_plans` | `(user_id, id)` | `name`, `created_at`, `archived_at` |
| `plan_versions` | `(user_id, plan_id, version)` | `created_at`, `status` (draft, approved), `approved_at`, `plan jsonb` (goal, SIPs per fund with scheme code and ISIN, assumptions, compounding, optimization run id), immutable once approved |

Tracking is computed from existing tables, not stored.

**APIs.** `GET/POST /api/finance/plans`, `POST /api/finance/plans/[id]/versions`,
`POST /api/finance/plans/[id]/versions/[version]/approve`,
`GET /api/finance/plans/[id]/tracking`, `GET /api/finance/plans/[id]/export?format=csv`.

**UI.** Plan → **Saved Plans**: list with status and progress; a
plan page with versions, actual-vs-planned table and export.

**Dependencies.** Phase 2 (goals), phase 5 (optimized plans).

**Effort.** **M**, 2 pull requests.

**Acceptance.** An approved version can't be edited (a new version is made);
missed SIPs match SIP history; export matches the approved version exactly.

## Phase 8: Kite Order Assistant and Prompt Generator

**Goal.** Turn an approved plan into broker actions the owner can check,
approve and verify, without pretending the broker can do what it can't.

**Owner.** `finance` for now (a cross-area feature). Proposed: a new
`finance-orders` sub-agent later. `finance-kite-sync` stays read-only and
only supplies data.

### What Kite exposes today

Checked on 16 December 2026 against Zerodha's documentation and the tool
schemas of the hosted Kite MCP connected to this workspace.

| Capability | Kite Connect, own app | Hosted Kite MCP (`mcp.kite.trade`) |
| --- | --- | --- |
| Fund holdings | `GET /mf/holdings` | `mutual_funds` tool, only mode `holdings` |
| Existing SIPs | `GET /mf/sips` (active and paused) | Not exposed |
| Fund orders | `GET /mf/orders` (last 7 days), `GET /mf/orders/:id` (any age) | Not exposed |
| Fund instrument list (Coin availability, minimums) | `GET /mf/instruments` (gzipped CSV with `minimum_purchase_amount`, `purchase_amount_multiplier`) | Not exposed |
| **Place a fund order** | **No**: "Order placement can't be done, as order placement needs payment from the user's bank account" ([Kite Connect docs](https://kite.trade/docs/connect/v3/mutual-funds/)) | **No** fund order tool |
| **Create, modify or cancel a SIP** | Not documented | Not exposed |
| Exchange orders (stocks, ETFs) | Yes | `orders` tool: NSE, BSE, MCX, NFO, BFO with CNC/MIS/NRML/MTF; placement requires Kite's own approval form or link |

Zerodha's open-source server lists `get_mf_holdings` as its only fund tool and
says the hosted version "excludes potentially destructive trading operations"
([kite-mcp-server](https://github.com/zerodha/kite-mcp-server)); the hosted
server now offers exchange order placement behind its own approval step, but
still nothing for Coin.

**Consequence.** Direct MCP execution of fund orders and SIPs is
**unavailable**. The capability registry will say so, and Prompt Generator
mode is the working path. In practice the generated prompt asks the local
agent to read and verify, prepare the checklist, and tell the owner which
steps to do by hand in Coin, then verify afterwards. Gold and silver
allocations could use exchange-traded ETFs through `orders`, but only as a
separate, explicitly approved option (open question).

### Scope

1. **Capability discovery (8.1).** At connect time, list the MCP server's
   tools and schemas (`tools/list`) and map them to the brief's capability
   table. Only exact, schema-checked tools count; names are never guessed.
   Stored with the date checked.
2. **Broker reconciliation (8.2).** Holdings, SIPs (own app only), recent
   orders and the fund instrument list; match by ISIN first, then scheme code,
   then AMC + name + plan + option, with a confidence and a manual check when
   not exact. Coin availability is kept separate from the full universe.
3. **Change planner (8.3).** Current SIPs against the approved plan version:
   new, increase, decrease, pause or cancel, keep, consider replacing; per
   action fund, scheme code, ISIN, current and proposed SIP, difference,
   frequency, instalment day, availability, reason. Totals: current, proposed,
   net difference, and one-time purchases kept apart from SIPs.
4. **Direct execution (8.4).** Built only as the gate: if a future capability
   check finds verified fund tools, every rule in the brief applies (preview,
   explicit approval of each order or a listed batch, re-validation just before
   submission, no substitution, no blind retries, status verified separately).
   Before any exchange order is approved, Miradhana shows the current price and
   the order price. Miradhana's own approval is required even if Kite's "allow
   future orders" permission is on.
5. **Prompt Generator (8.5–8.7).** Builds the prompt from the approved plan
   version and the discovered capabilities, with every element the brief lists
   (objective, target, profile, allocations, exact identifiers, reconciliation,
   actions, unsupported operations, confirmation and verification rules) and a
   structured report template (JSON and a table). It refuses to generate when a
   scheme identifier is missing or unverified, and never includes tokens.
6. **Execution reconciliation (8.8).** Three states (recommended, approved,
   verified with broker). Import the agent's report or re-sync from Kite;
   match broker data to actions; flag failed, rejected or incomplete ones;
   update the plan only from verified broker data.

### Data model (Supabase, personal)

| Table | Key | Columns |
| --- | --- | --- |
| `broker_capabilities` | `(user_id, provider, checked_at)` | `tools jsonb` (names and schemas), `capabilities jsonb` (the brief's table) |
| `scheme_mappings` | `(user_id, broker, broker_fund_id)` | `scheme_code`, `isin`, `match` (isin, code, name), `confidence`, `verified_at` |
| `execution_batches` | `(user_id, id)` | `plan_id`, `plan_version`, `mode` (direct, prompt, manual), `approved_at`, `status` |
| `execution_actions` | `(user_id, batch_id, action_id)` | `action`, `scheme_code`, `isin`, `current_sip`, `proposed_sip`, `amount`, `frequency`, `instalment_day`, `state` (recommended, approved, submitted, pending, successful, rejected, failed, verified), `broker_order_id`, `failure_reason` |
| `execution_audit_log` | `(user_id, id)` | `at`, `batch_id`, `event`, `plan_version`, `tool`, `broker_response jsonb`, `verification` — append-only: a trigger rejects update and delete |

### APIs

`GET /api/kite/capabilities`, `GET /api/finance/execution/changes?plan=&version=`,
`POST /api/finance/execution/batches` (approve a listed batch),
`POST /api/finance/execution/batches/[id]/prompt`,
`POST /api/finance/execution/batches/[id]/report` (import the agent's report),
`POST /api/finance/execution/batches/[id]/reconcile`.

### UI

Plan → **Kite Order Assistant**: connection status, capability
status, last sync, existing and proposed SIP totals, counts of new orders,
modifications, cancellations and unavailable funds; then the brief's three
stages (Review plan, Generate execution prompt, Verify execution). A badge
says which route applies: direct execution available, Prompt Generator,
manual execution required, or execution verified.

### Dependencies, risks, effort

- Depends on: phase 7 (approved plan versions); the own Kite app for SIPs and
  the instrument list (quick connect has neither).
- Risks: the agent rule "Miradhana only reads from Kite" in `.claude/agents/finance.md`
  stays true for the Prompt Generator; direct mode would need the owner to
  change it. Zerodha may rename tools (decision 0003 already notes this).
- Effort: **L**, 3 pull requests: capabilities and reconciliation (M), change
  planner and Prompt Generator (M), verification and audit log (M).

### Acceptance (from the brief)

Tools are discovered, not assumed; unsupported capabilities are reported;
exact identifiers validated; no order without explicit approval; ambiguous
submissions not retried; status verified independently; reports reconcile
against broker data; the prompt is complete, invents nothing, has a
confirmation gate and a report template, and works with no direct execution.

## Dependency order and pull requests

```mermaid
flowchart TD
  s0["Decisions 0008 and 0009 accepted"] --> s1
  p12["Phases 1–2<br/>(feat/plan-goal-simulator)"] --> p5
  s1["Fund database plumbing<br/>(platform)"] --> p3a["Daily NAV sync<br/>(finance-mf)"]
  p3a --> p3b["Backfill + quality<br/>(finance-mf, platform)"]
  p3b --> p3c["Metadata: TER, AUM, riskometer,<br/>managers, benchmarks"]
  p3c --> p3d["Holdings and sectors"]
  p3b --> p4["Phase 4 metrics + Discovery"]
  p3d --> p4
  s2["Optimizer service skeleton<br/>(platform)"] --> p5["Phase 5 optimizer"]
  p4 --> p5
  sw["Projection switch<br/>(if not in phases 1–2)"] --> p5
  p5 --> p6["Phase 6 scenarios"]
  p5 --> p7["Phase 7 saved plans"]
  p7 --> p8["Phase 8 Order Assistant"]
```

| # | Pull request | Branch | Agent | Size |
| --- | --- | --- | --- | --- |
| 1 | This roadmap and decisions 0008, 0009 (Proposed) | `docs/roadmap-scaling` | — | S |
| 2 | Fund database connection, `db/fund-migrations/`, runner `--database fund`, CI job, db:fake fixture | `feat/platform-fund-db` | `platform` | S |
| 3 | Scheme master and daily NAV sync, `/api/funds/*`, freshness line, fund detail from the database | `feat/mf-data-nav-sync` | `finance-mf` | M |
| 4 | Backfill workflow, R2 archive, quality checks, nightly backup | `feat/mf-data-backfill` | `finance-mf` + `platform` | M |
| 5 | Metadata jobs (TER, AUM, riskometer, managers, benchmarks) | `feat/mf-data-metadata` | `finance-mf` | M |
| 6 | Holdings and sector allocation (owner's AMCs first) | `feat/mf-data-holdings` | `finance-mf` | L |
| 7 | Optimizer service skeleton: FastAPI, signing, health, CI, hosting | `feat/optimizer-service` | `platform` | M |
| 8 | Metrics job and Fund Discovery | `feat/fund-discovery` | `finance-mf` | M |
| 9 | Projection switch (if not already shipped) | `feat/projection-compounding` | `finance` | S |
| 10 | Optimizer model, validation and UI | `feat/portfolio-optimizer` | `finance-optimizer` | L |
| 11 | Scenarios and stress tests | `feat/plan-scenarios` | `finance` | M |
| 12 | Saved plans and tracking | `feat/saved-plans` | `finance-mf` | M |
| 13 | Order Assistant: capabilities, change planner, Prompt Generator, verification | `feat/kite-order-assistant` | `finance` | L |

Sizes: **S** about a day, **M** a few days, **L** one to two weeks of focused
work. Migration numbers are taken at the time of each pull request (the next
free number after `0012` in `supabase/migrations/`; the fund database numbers
its own from `0001`).

## Open questions for the owner

1. **Run a server or pay?** Oracle Always Free (free, but a VM to patch and
   back up, with reclamation risk), Neon Launch (~$4–7 a month, estimate), or
   Supabase Pro ($25 a month, everything in one place with backups)?
2. **Accept decision 0008?** A Python service again, against 0007. Is a Vercel
   Service (beta) acceptable as its first host?
3. **Third-party data terms.** Tigzig and mfapi.in don't state commercial-use
   terms. Is Miradhana strictly personal (then fine to use them, with AMFI as
   the source of truth), or will it be offered to others?
4. **Holdings coverage.** Parse every AMC's monthly disclosure (about 50
   formats), or only the AMCs of funds held and shortlisted?
5. **Benchmark data.** Which source for index total-return series (NSE Indices
   and others): manual download, a paid feed, or skip benchmark-relative
   metrics at first?
6. **Expected returns.** Should the optimizer use the same category rates as
   Plan's return switcher (simplest, consistent), or separate rates?
7. **Gold and silver.** Funds of funds through Coin only, or allow ETFs bought
   on the exchange (which the hosted Kite MCP can place, with approval)?
8. **New agents.** Add `finance-optimizer` (Python) and later `finance-orders`
   to `.claude/agents/`?
9. **Plan tab length.** Eight sections is a long page; use a segmented control
   or sub-pages inside Plan?

## What could not be verified

- Postgres size on a 64-bit server: measured on 32-bit PGlite, the 64-bit
  figure is calculated.
- AMFI's exact current count of scheme lines in NAVAll.txt (the file is
  1,540,687 characters; the line count above is an estimate from line length).
- AMFI's terms for reuse of its files, and the date limits of its historical
  NAV download.
- MFNAV: no official API or documentation found.
- The size of the historical-mf-data SQLite release and its history start.
- Whether Supabase Cron is on the Free plan (its docs page doesn't say).
- Cold-start times for Vercel Python Services, Cloud Run and Fly; whether the
  Python stack fits Vercel's 500 MB bundle.
- Whether Google Cloud Run needs a card on file, and whether Oracle's idle
  reclamation would actually trigger for this workload.
- Exact SEBI deadlines and file formats for monthly portfolio disclosures.
- Neon's monthly bill: depends on how many hours the database stays awake.
