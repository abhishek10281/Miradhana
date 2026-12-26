# Miradhana API

Every route answers for one user only. With Google sign-in on, that is the
signed-in, invited user (the Auth.js session cookie; without one: `401
{"error": ...}`); with sign-in off, it is the one local user (`you@example.com`).
The two ingest routes take a Kite sync token instead. Routes of a module that
is off for the install (`MIRADHANA_MODULES`, see `src/lib/modules.ts`) or of a
data source that is off (`MIRADHANA_DATA_SOURCES`: `/api/kite/*`,
`/api/kite-mcp/*`, `/api/portfolio/import`) answer `404`. With Supabase and no
sign-in, or a half set up one (and `MIRADHANA_ALLOW_OPEN` unset), every route answers `503`. Numbers
are rupees. Times are ISO 8601.

Finance numbers are worked out from the database: the latest saved snapshot
(refreshed each time `/api/portfolio` reads Kite, or a CSV is imported) plus the user's saved settings.
Logic lives in `src/lib/insights.ts` (pure, unit-tested) and
`src/lib/financeDb.ts` (database reads).

## Account and access

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/me` | email, name, owner flag, `modules` (on for this install), `dataSources` (on for this install), `access` (`google`, `open`, or `demo` for a visitor of `/demo`), `storage` (`supabase`, `own`, `local` or `memory`), server setup (`database`, `encryption`), `ownDatabase` (this person keeps their data in a database of their own), `needsDatabase` (and hasn't connected it yet), Kite app and quick-connect status |
| GET / POST / DELETE | `/api/members` | owner only, with Google sign-in: list (`ownDatabases` says whether invited people bring their own), invite (`{email}`), remove (`?email=`; also forgets the connection to their database, whose data stays) |
| GET | `/api/me/database` | **invited people only** (`403` for owners, and where everyone shares the install's database): `{ connection: { kind, host, port, database, user, encrypted } \| null, lock: "no-key" \| null, problem, report: { version, milliseconds, pending, strangers } \| null }`. Never the password |
| POST | `/api/me/database/test` | body `{ url, certificate? }`, Postgres, MySQL or MariaDB: signs in and answers `{ report }`; saves nothing. Errors as for `/api/settings/database/test` |
| PUT | `/api/me/database` | body `{ url, certificate?, createTables? }`: tests, then encrypts and saves this person's connection; answers as GET. `409` with `needsTables` until `createTables` is true. Logged as `database_connected` |
| DELETE | `/api/me/database` | forgets this person's connection; their database keeps its data. Logged as `database_disconnected` |
| GET / PUT | `/api/state` | saved settings by key (simulator dials, saved plans, target split, hidden modules, FIRE inputs, assets, spending totals, alert rules and dismissed alerts…); PUT `{key: value}` |

## Platform: setup, account data, activity and errors

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/setup` | **owners only** (also blocked in middleware, `403` otherwise): `{ summary: {ok, missing, warn, info}, sections: [{ id, title, checks: [{ id, label, status, detail, fix? }] }], ledgerFound }` for environment variables (present or missing, never values), database, each migration, Google sign-in (redirect URI to register) and Kite |
| GET | `/api/settings/database` | **owners only** (like every route here under `/api/settings`): `{ storage, from: "environment" \| "settings" \| null, connection: { kind: "postgres" \| "mysql" \| "sqlite", host, port, database, user, encrypted } \| null, lock: "environment" \| "open" \| "no-key" \| "no-disk" \| null, problem, report: { version, milliseconds, pending, strangers } \| null }`. Never the password |
| POST | `/api/settings/database/test` | body `{ url, certificate? }`, where `url` starts with `postgresql://`, `mysql://`, `mariadb://` or `sqlite:`: signs in and answers `{ report }`; saves nothing. `400` unreadable string, `409` locked here, `422` couldn't connect, `429` after 10 tries in 10 minutes, `403` from another site |
| PUT | `/api/settings/database` | body `{ url, certificate?, createTables? }`: tests, then encrypts and saves the connection and switches to it; answers as GET. `409` with `needsTables` until `createTables` is true. Other errors as for the test. Logged as `database_connected` |
| DELETE | `/api/settings/database` | forgets the saved connection and returns to the built-in database; the database keeps its data. Logged as `database_disconnected` |
| GET / POST | `/api/settings/encryption` | `{ source: "key" \| "auth-secret" \| null, counts: { current, outdated, unreadable } }`; POST encrypts outdated secrets again with the current key and adds `encrypted`. Logged as `secrets_encrypted_again` |
| GET | `/api/account/export?format=json` | download of everything stored for you: `{ format, version, exportedAt, email, tables: { <table>: rows } }`. Every table with a `user_id` column (found from the migrations), `members`, `holding_snapshots` of your snapshots and your own `audit_log`; Kite API keys and `*_enc` columns left out. `format=holdings`: latest snapshot's holdings as CSV; `format=history`: money in/out log as CSV. `400` for any other format. Logged as `data_exported` |
| DELETE | `/api/account` | body `{ confirm: "<your email>" }`: deletes your rows from every table, your audit entries and invite, anonymises entries naming you, and clears the session cookie. `400` wrong confirmation, `403` for the last owner, `502` if a table couldn't be cleared. Returns `{ deleted, removed: { <table>: rows }, stillOwner }` |
| GET | `/api/audit?limit=100` | recent activity, newest first: `{ configured, everyone, entries: [{ id, at, actor, action, target, detail }] }`. Owners get everyone's (`?mine=1` for their own); others only their own. Actions: `sign_in`, `kite_connected`, `kite_disconnected` (target `app` or `mcp`), `member_invited`, `member_removed`, `data_exported`, `account_deleted` |
| POST | `/api/errors` | the browser reports an error: `{ kind: "boundary" \| "window" \| "promise", message, path?, digest? }`. Scrubbed of emails, long numbers, tokens and query strings; no user stored; rate-limited. Always `202 { accepted }` |
| GET | `/api/errors` | **owners only**: the 50 latest reports `{ configured, reports: [{ id, at, source, kind, message, path, digest }] }`. Server route errors arrive through `src/instrumentation.ts` (`onRequestError`) |

## Kite

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/kite-mcp/login?next=/` | quick connect: starts Kite sign-in (OAuth + PKCE) |
| GET | `/api/kite-mcp/callback` | finishes it, stores the encrypted token |
| POST / DELETE | `/api/kite-mcp/logout` | end today's session / forget the account |
| POST / DELETE | `/api/kite/keys` | save (`{apiKey, apiSecret}`) / remove your own Kite Connect app |
| GET | `/api/kite/login?next=/` and `/api/kite/callback` | daily login with your own app |
| POST | `/api/kite/logout` | end today's session |

## Brokers

Every route answers for the signed-in person only. Miradhana only calls a broker's read tools (holdings, positions, profile); order, GTT, alert and transfer tools are refused before anything is sent (`assertReadOnlyCall` in `src/lib/brokerMcp.ts`).

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/brokers` | Settings → Brokers: `connections` (Zerodha quick connect and own app, INDmoney, Upstox, FYERS, Dhan, Groww and Angel One uploads, manual entry), each with status, account, last sync and holdings in today's portfolio; `connectors`, every connector Miradhana has (`id`, `broker`, `label`, `method`, `reads`, `dataSource`, `on` when this install switches its data source on, `disabled` on the public demo except the CAS, `connected`); `demo: true` on a demo-only install, where made-up connections are listed and nothing can connect |
| DELETE | `/api/brokers?id=` | disconnect one connection (`zerodha-mcp`, `zerodha-app`, `groww`, `indmoney`, `upstox`, `fyers`, `dhan`, `angelone`, `manual`) and forget its tokens. Its holdings leave today's portfolio; earlier snapshots keep them. Answers the same as GET |
| POST | `/api/brokers/sync` | "Sync now": body `{ id? }` reads one connection, or every one that can be read. Saves the consolidated portfolio when something changed. Answers `{ live, saved, liveBrokers, connections }` |
| POST | `/api/brokers/upload` | brokers that connect by file, at most 1 MB. **Groww, Angel One**: body `{ broker, csv }`, the holdings table the browser cut out of the broker's file or Miradhana's template; answers `{ saved, stocks, problems }`. **CAS statement**: body `{ broker: "cas", funds }`, the fund rows the browser read from the PDF, each exactly `isin`, `name`, `folio`, `units`, `invested`, `current`; anything shaped like a PAN or e-mail address, or any other field, is refused; only what no connected broker already counts is added; answers `{ saved, funds, alreadyCounted: [{ isin, folio, alreadyAt, addedUnits }], problems }`. Replaces that broker's holdings; other brokers' stay. The first save drops the demo's made-up stocks and funds before anything is compared or saved. `400` when nothing could be read or a check fails, `403` on the public demo, `409` before migration 0010 |
| GET | `/api/brokers/<broker>/login?next=/settings/brokers` | sign in to a broker's MCP server (`indmoney`, `upstox`, `fyers`, `dhan`): OAuth 2.1 with PKCE and dynamic client registration; state and verifier wait in encrypted, httpOnly cookies for 10 minutes. Returns to `next` with `?broker=not-approved` when the broker refuses to register this install's address. `404` for brokers that don't sign in this way or whose data source is off |
| GET | `/api/brokers/<broker>/callback` | the broker sends the person back here: checks the state, swaps the code for a token, saves it encrypted (`broker_connections`), reads holdings once, and returns to `next` with `?broker=connected` (or `state-mismatch`, `cancelled`, `failed`, `not-saved` when the database refused it) |

`GET /api/portfolio` and `POST /api/portfolio/ingest` now return one consolidated portfolio: each fund and stock carries `brokers`, one `{ broker, units, invested, current }` part per broker it sits at. `GET /api/finance/history` adds `broker` to each money in/out row.

## Portfolio and finance

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/portfolio` | funds, stocks and SIPs: live from Kite when a Kite data source is on and a session is valid, otherwise the last snapshot (demo data, a CSV import or an earlier Kite read). A live read is saved only when something changed (holdings, units, invested, SIPs, or the value on a new day). `source`: `live` / `saved` / `none`; `via`: `app` / `mcp`; `madeUp: true` while it is the demo's made-up portfolio. `503 { error }` when the saved portfolio can't be read, never an empty one |
| POST | `/api/portfolio/ingest` | **No session**: `Authorization: Bearer <Kite sync token>`. Body `{ fundHoldings, stockHoldings }` as Kite returns them (up to 2,000 rows each). Saves a snapshot only when something changed; answers `{ saved, reasons, funds, stocks }`. 401 for a missing or unknown token (10 failures per address per 15 minutes, then 429) |
| POST | `/api/portfolio/import` | the **manual** data source: body `{ csv }` with columns `type,name,id,category,units,invested,current,sip` (template in Settings; logic in `src/lib/holdingsCsv.ts`), at most 1 MB. The file is the whole portfolio: saved as a snapshot (source `manual`) when anything changed. Answers `{ saved, reasons, funds, stocks, problems }`; `400` when no row could be read, `413` too large |
| GET / POST / DELETE | `/api/portfolio/sync-token` | the signed-in person's Kite sync token: status, make a new one (shown once in the answer), revoke |
| GET | `/api/finance/history` | snapshots, money in/out log, SIP change log, current SIPs (also read by Overview's morning card and weekly review) |
| GET | `/api/finance/returns` | per-holding cash flows since tracking began |
| GET | `/api/finance/sip-history?fy=2026-27` | fund × month grid for one financial year: amount per month, usual SIP amount, missed months, totals, years with data, and how far back data goes |
| POST | `/api/finance/sip-history/import` | `{ orders: [...] }` parsed from a Console tradebook CSV (up to 20,000); returns `{ imported }`. Orders already saved are left alone |
| GET | `/api/finance/lots` | every saved mutual fund order (`orders`: buys and sells, oldest first, dates as YYYY-MM-DD) and `debitDays` (fund id → day of the month of its first SIP order). Used for the SIP calendar and the exit load and ELSS lock-in check. |
| GET | `/api/finance/mf-plans` | SWP and STP plans (`plans`: `id`, `kind` swp/stp, `from_fund_id`, `from_fund`, `to_fund_id`, `to_fund`, `amount` or `units` a month, `day_of_month`, `starts_on`, `ends_on`, `status` active/paused) and every recorded redemption and switch, newest first (`transactions`: `order_id`, `kind` redemption/switch_out/switch_in, `traded_on`, `fund_id`, `fund`, `amount`, `units`, `nav`, `plan_id`, `source` coin/manual/paste). Answers `{ needsMigration: "0009_mf_swp_stp.sql" }` (200) when the tables are missing |
| POST / DELETE | `/api/finance/mf-plans` | POST adds a plan, or replaces it when `id` is given (pause and resume send the plan with the new `status`); SWP needs `amount` or `units`, STP an `amount` and a different `to_fund_id`; answers `{ plan }`. DELETE `?id=` removes it; its recorded transactions stay |
| POST / DELETE | `/api/finance/plan-transactions` | POST `{ source: "manual" \| "paste", transactions: [...] }` (rows as for the Coin ingest) saves redemptions and switches typed in or pasted; only new or changed rows are written; answers `{ written, unchanged, skipped }`. DELETE `?order_id=&kind=` removes a typed-in or pasted row (Coin rows can't be removed here). 409 until migration 0009 is applied |
| POST | `/api/finance/coin-ingest` | **No session**: `Authorization: Bearer <Kite sync token>` (same token, failure limit and checks as `/api/portfolio/ingest`). Body `{ transactions: [{ order_id, date, fund, fund_id?, type, amount, units?, nav?, status? }] }` read from Zerodha Coin's order history (at most 2,000 rows, 1 MB). `type` as Coin shows it: redemptions and SWP become `redemption`, switch/STP out and in become `switch_out` / `switch_in`; purchases and failed, cancelled or pending orders are skipped. Dates as YYYY-MM-DD, DD-MM-YYYY or "5 Dec 2026"; amounts may be text like "₹1,25,000". Saved once per order and leg (re-sending writes nothing); answers `{ written, unchanged, skipped }`; 409 until migration 0009 is applied |
| GET | `/api/finance/fund-data?code=<scheme code>` | a fund's public NAV history from mfapi.in, fetched on the server and cached for a day: `{ available: true, meta: { schemeCode, schemeName, fundHouse, category, isinGrowth, isinReinvestment }, navs: [["YYYY-MM-DD", nav], ...] }`, oldest first. `{ available: false, error }` (still 200) when mfapi.in doesn't answer |
| GET | `/api/finance/fund-data?isin=&name=` | finds a fund's scheme: searches mfapi.in by name and checks the likeliest schemes' ISINs. `{ available, match: { schemeCode, schemeName } \| null, candidates: [...] }`; `match` only on an exact ISIN match, otherwise the person picks from `candidates` |
| GET | `/api/finance/insights` | `returns` (gain and XIRR per holding and overall; XIRR after 90 days), `rebalancing` (drift vs target, where to send this month's SIPs), `fire` (FI number, year reached), `tax` (FY, unrealised equity gains, tax-free long-term gains left, ELSS funds), `sipChecks` (SIPs with no instalment for 35+ days) |
| GET | `/api/finance/networth` | Kite portfolio + manual assets − loans, with the asset list |
| GET | `/api/finance/spending` | monthly totals by category, 3-month average, savings rate |
| GET | `/api/finance/scenarios` | saved simulator scenarios compared at 5/10/20 years and at the end |

## Budget

The Budget module, from migrations `0004_budget.sql` and `0008_budget_setup.sql`. Logic in `src/lib/budget.ts`
(pure, unit-tested), database access in `src/lib/budgetDb.ts`. Months are
`YYYY-MM`. Statement files are parsed in the browser; the server re-checks
every line and categorises it again with the person's rules.

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/budget?month=2026-12` | the month (default: this month): `setup` (the fixed `salary` in force and `nextSalary`, fixed costs in `groups` with `lines` and `subtotal`, `fixedTotal`, `fixedShare`, `leftAfterFixed` = salary − fixed costs, `unset` items without an amount; the credit card bill is listed with `counted: false`), `setupReady` (false until migration 0008 is applied), `salaries` (every salary change), `summary` (salary and where it came from: `manual` for this month only, `fixed`, or `statement`; `salaryCredit` found in the statement, opening balance, `planned` rows with status `paid` / `late` / `due` / `overdue` / `missed` / `upcoming` / `unset`, extras, spent, saved, left, still due, each category as a share of salary with last month and the usual amount, `lastMonth`, `threeMonthAverage`), `patterns` (category per month, top merchants, biggest changes), the month's `transactions`, recurring `items` with amount history, `rules`, and `months` with data. The first call creates the default items |
| PUT | `/api/budget/salary` `{amount, fromMonth?, creditDay?}` | the fixed monthly salary from `fromMonth` (default this month) onward; earlier months keep theirs, a change already set for a later month stays. Needs migration 0008 |
| DELETE | `/api/budget/salary?fromMonth=…` | remove the salary change made in that month (the earlier salary carries on) |
| POST | `/api/budget/items` `{name, amount, dueDay?, category, payee?, parentId?, fromMonth?, isGroup?}` | add a fixed cost, or with `isGroup: true` a group (Home, Family) to put costs in |
| PATCH | `/api/budget/items` `{id, name?, category?, dueDay?, payee?, amount?, fromMonth?, stopsMonth?, parentId?}` | edit; `amount` applies from `fromMonth` onward; `stopsMonth` is the last month it runs (`null` restarts it); `parentId` moves it to another group (`null`: on its own) |
| POST | `/api/budget/starter` `{month?}` | add the suggested fixed costs not there yet (by id or name), without amounts; a lone Rent moves under Home. Returns `{added}` |
| DELETE | `/api/budget/items?id=…` | delete an item and its sub-items from every month |
| POST / DELETE | `/api/budget/extras` `{month, name, category, amount}` / `?id=` | add or remove a one-month extra |
| PUT | `/api/budget/month` `{month, salary?, openingBalance?, paid?: {id, paid}}` | a salary for this month only and the opening balance (`null` goes back to the fixed salary, else the statement); tick an item or extra off by hand |
| POST | `/api/budget/transactions` `{transactions: [...]}` | save parsed statement lines (up to 5,000); returns `{imported, duplicates, skipped}`; lines already saved are left alone |
| PATCH | `/api/budget/transactions` `{key, category?, itemId?, remember?}` | correct a category or tie a line to an item; `remember: true` saves a rule for the merchant and applies it to every saved line from it |
| DELETE | `/api/budget/transactions?key=…` | remove one line |
| DELETE | `/api/budget/rules?pattern=…` | forget a saved category rule |

Without migration 0004 the routes answer `502 {"error": "Run migration 0004_budget.sql first."}`. Without 0008 everything works as before (`setupReady: false`, salary per month, groups only through their items) and `PUT /api/budget/salary` answers 502 with a hint.

## Stocks

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/stocks/insights` | `concentration` (share by value today, warnings: one naming every stock over 15% of stocks, top 3 over 60%, stocks over 30% of everything) and `today` (rupee and % change, top gainers and fallers) |
| GET | `/api/stocks/trades` | every imported equity trade, oldest first (`trade_key`, `symbol`, `isin`, `exchange`, `transaction_type`, `quantity`, `price`, `traded_on`, `order_id`, `trade_id`) and `coverage` (`count`, `first`, `last`). The browser works out lots, realised gains, harvesting and returns from these (`src/lib/stockTrades.ts`) |
| POST | `/api/stocks/trades/import` | `{ trades: [...] }` parsed in the browser from a Console equity tradebook (up to 20,000); returns `{ imported, alreadySaved, skipped }`. Trades already saved (same key) are left alone. `502` with "Run migration 0006_stock_trades.sql first." until the table exists |
| GET | `/api/stocks/tax?fy=2026-27` | stock numbers for the Tax module: `realisedShortTerm`, `realisedLongTerm` and `intraday` from imported trades (FIFO), `unrealisedShortTerm` and `unrealisedLongTerm` of shares held today at the latest saved prices, `unpriced` symbols, `trades`, `asOf`. The ₹1.25 L allowance isn't applied (it's shared with funds) |

## Ask

Module `ask`. Nothing asked or answered is stored or logged.

| Method | Path | Does |
| --- | --- | --- |
| GET | `/api/ask` | `{ engine: "builtin" \| "local", model, problem, suggestions: [{ id, text, topic, popular }] }`. `problem` says in words why typed questions don't work (Ollama not running, model not downloaded, a setting refused), or is null |
| POST | `/api/ask` | body `{ question }` (1 to 500 characters) or `{ suggestion }` (an id from GET), plus `history: [{ question, answer, lookUps: [{ name, input }] }]`, the last 6 used; `lookUps` are the ones received with that answer, and the last 3 are checked and run again. Answers a `text/event-stream` of `data:` lines: `{ type: "status", text }`, `{ type: "lookUps", lookUps: [{ name, input }] }`, `{ type: "sentence", text }`, `{ type: "figures", figures: [{ id, label, value, unit, asOf, href }] }`, then `{ type: "done" }` or `{ type: "error", code: "model_unavailable" \| "failed" }`. Before the stream: `400` not a valid question, `403` from another site or a typed question with no model here, `413` over 16 KB, `415` not JSON |

## Change log

Newest first. Every pull request that adds, changes or removes a route adds a
line here (CI fails a pull request that touches `src/app/api/` without changing
this file). Earlier routes are described in the sections above.

| Date | Pull request | Change |
| --- | --- | --- |
| 2026-12-26 | #47 | `GET /api/brokers/<broker>/login` returns with `not-approved` when the broker refuses this install's address, instead of `unavailable`, and asks only for scopes that read. `upstox`, `fyers` and `dhan` join `indmoney` on `login`, `callback`, `POST /api/brokers/sync` and `DELETE /api/brokers`, each with its own data source, on by default |
| 2026-12-26 | #46 | `POST /api/brokers/upload` takes `groww`. `/api/brokers/groww/login` and `/callback` answer `404`: Groww's sign-in never accepted Miradhana. The `groww-mcp` data source is gone. `DELETE /api/brokers?id=` now takes that broker's holdings out of today's portfolio, as described; before, they stayed |
| 2026-12-25 | #45 | The broker and Kite quick connect sign-ins (`login` and `callback`) return with `not-saved` when the database refuses to save the connection, instead of `failed`. `login` now stops before the broker's page |
| 2026-12-24 | #39 | Invited people bring their own database: added `GET`, `PUT` and `DELETE /api/me/database` and `POST /api/me/database/test`. Until one is connected, every route that needs their data answers `409` with `needsDatabase: true`. `GET /api/me` adds `ownDatabase` and `needsDatabase`, `GET /api/members` adds `ownDatabases`. |
| 2026-12-24 | — | The `503` of `GET /api/portfolio` and `GET /api/brokers` says so when the database refuses the server access to its tables, and `GET /api/setup` names that problem and its fix. |
| 2026-12-24 | #39 | `GET /api/account/export` answers `503 { error }` when the database can't be read, instead of half an export. The `503` of `GET /api/portfolio` gives the reason when an invited person's own database can't be reached. |
| 2026-12-24 | #38 | `GET /api/portfolio`, `GET /api/brokers` and `POST /api/brokers/sync` answer `503 { error }` when the saved portfolio can't be read, instead of an empty portfolio. A sync then saves nothing. |
| 2026-12-24 | — | `/api/settings/database` and its test take `sqlite:<file name>`; `connection.kind` can be `sqlite`, with only `database` filled in. |
| 2026-12-24 | — | `/api/settings/database` and its test take MySQL and MariaDB addresses; `connection` has a `kind`. `storage` in `GET /api/me` says `own` instead of `postgres` for any database by connection string. |
| 2026-12-23 | #24 | With Google sign-in and the `demo` source on, a visitor of `/demo` gets the demo from every reading route: `GET /api/me` answers `access: "demo"`, `dataSources: ["demo"]` and `storage: "memory"`; anything that would save answers `403` except `POST /api/ask` (ready-made questions only); broker sign-ins, `/api/setup` and `/api/settings/*` answer `404`. With sign-in half set up every route answers `503`. |
| 2026-12-23 | — | Added `GET`, `PUT` and `DELETE /api/settings/database`, `POST /api/settings/database/test`, `GET` and `POST /api/settings/encryption`, all owners only. `storage` in `GET /api/me` can be `postgres`. |
| 2026-12-23 | — | The first real save (a broker sync, `POST /api/brokers/upload`, `POST /api/portfolio/ingest`, a CSV import or a disconnect) drops the demo's made-up stocks and funds, outside the public demo. `GET /api/portfolio` adds `madeUp: true` while the portfolio is the demo's (never for a visitor of `/demo`, whose demo stays). |
| 2026-12-23 | — | Brokers: `indmoney` joins Groww on `GET /api/brokers/<broker>/login` and `/callback` (INDmoney MCP, its own data source `indmoney-mcp`, on by default), on `POST /api/brokers/sync` and `DELETE /api/brokers?id=indmoney`. `GET /api/brokers` lists its connector. |
| 2026-12-23 | — | `GET /api/ask`: each of `suggestions` also has its `topic` and whether it is `popular` (shown first). There are 24 now. |
| 2026-12-23 | #18 | `GET /api/stocks/insights`: `concentration.warnings` has one line naming every stock over the limit, instead of one line per stock. |
| 2026-12-22 | — | Added `GET` and `POST /api/ask` (module `ask`): suggested questions, and typed ones with a local model. |
| 2026-12-22 | — | `GET /api/brokers`: `options` (only the connectors this install allows) is replaced by `connectors` (every connector, with `on`, `disabled` and `connected`). Broker, Kite and Kite MCP sign-ins now return to `/settings/brokers` by default. |
| 2026-12-22 | — | `POST /api/brokers/upload` takes CAS statement fund rows (`broker: "cas"`), refuses PAN- or e-mail-shaped content, and answers `403` on the public demo. Every page now sends a Content-Security-Policy. |
| 2026-12-22 | — | Brokers: added `GET`/`DELETE /api/brokers`, `POST /api/brokers/sync`, `POST /api/brokers/upload`, `GET /api/brokers/<broker>/login` and `/callback`. `/api/portfolio` and `/api/portfolio/ingest` return holdings with `brokers` parts; `/api/finance/history` adds `broker` to money in/out rows. |
| 2026-12-18 | — | Miradhana 0.1, ported from the finance and stocks parts of an earlier app. Added `POST /api/portfolio/import` (holdings CSV); `/api/me` returns `modules`, `dataSources`, `access` and `storage` instead of `menu`; module and data-source gating; goal, to-do, health and therapy routes not carried over. |

### Example

```bash
curl -s -b "authjs.session-token=$SESSION" https://your-miradhana.example.com/api/finance/insights | jq '.returns.portfolio'
```

```json
{ "since": "2026-08-05T04:30:00Z", "days": 131, "startValue": 1100399, "putIn": 155000, "takenOut": 0, "now": 1310319, "gain": 54920, "xirr": 0.136 }
```
