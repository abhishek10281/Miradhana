# The demo makes way for real data

- Status: Shipped (PR #21)
- Owner agent: platform
- Last updated: 2026-12-23

## Problem

A fresh install starts with the demo on (`MIRADHANA_DATA_SOURCES` includes
`demo` by default), and the demo seeds its made-up funds and stocks at real
broker names: Zerodha, Groww and Angel One. A sync keeps every broker that has
saved holdings, so after someone connected their real Zerodha, the made-up
Groww and Angel One holdings stayed next to it, and a CAS upload counted
made-up funds as "already at Zerodha". The owner asked to drop the demo's
stocks and funds so the broker connectors are what he sees.

## User flow

1. A new install shows the demo portfolio, as before.
2. The person connects a broker, uploads a holdings file or a CAS statement,
   or imports a CSV.
3. That first real save clears the demo's stocks and funds first, then saves
   what was read. Overview, Funds and Stocks show only the person's own
   holdings, and Settings → Brokers lists only real connections.
4. Taking `demo` out of `MIRADHANA_DATA_SOURCES` and restarting clears them
   too, for a database kept on disk (`MIRADHANA_DATA_DIR`).

On the public demo (`MIRADHANA_DATA_SOURCES=demo`) nothing can be saved, so
the demo stays as it is.

## Screens

No new screen. While the demo portfolio is showing on an install that can
save, the CAS preview counts none of the made-up funds as already held, so a
fund the demo happens to hold at Zerodha shows "Adds". Settings → Brokers
shows the demo's made-up connections only while the demo portfolio is the
latest one.

## Data model

None: no migration. The rows deleted are exactly the ones the seed
(`src/lib/demoSeed.ts`) wrote for stocks and funds, matched on the keys it
wrote:

| Table | Matched on |
| --- | --- |
| `snapshots` (with `holding_snapshots` and `investments`, on delete cascade) | `source = 'demo'` |
| `investments` | the demo's fund ISINs (money moves a save made before this change recorded) |
| `sips`, `sip_events` | the demo's fund ISINs |
| `mf_orders` | the seed's order keys (`demo-elss-0` to `11`) |
| `mf_plans`, `mf_plan_transactions` | plan ids `demo-swp`, `demo-stp` |
| `stock_trades` | the seed's trade keys |

Budget tables and `app_state` settings are left alone.

## API

- Every save (`POST /api/brokers/sync` and the live sync behind
  `GET /api/portfolio`, `POST /api/brokers/upload`, `POST /api/portfolio/import`,
  `POST /api/portfolio/ingest`, `DELETE /api/brokers`) clears the demo first,
  outside the public demo.
- `GET /api/portfolio` adds `madeUp: true` while it shows the demo portfolio
  on an install where a real save will replace it.

## Logic

- `dropDemoHoldings(client, user)` in `src/lib/demoSeed.ts` deletes the rows
  above. It looks for a demo snapshot first and does nothing when there is
  none, so it is cheap to call before every save. The keys come from the same
  lists the seed uses, so the two can't drift apart.
- `dropDemoBeforeSave(user)` in `src/lib/brokerSync.ts` calls it unless the
  install is the public demo; `saveConsolidated` calls it first, and the CAS
  upload calls it before comparing the statement with what is held.
- `src/lib/embeddedDb.ts` calls `dropDemoHoldings` on start when `demo` is off.
- Edge: an install that saved real data before this change may hold made-up
  stocks inside that saved snapshot (they were carried over at Groww and
  Angel One). Those can't be told apart from real ones by key, so they stay
  until that broker is disconnected in Settings.

## Privacy and security

Only made-up rows are deleted, each matched on the exact key the seed wrote;
a real holding, trade or order is never touched. No personal data is read or
written.

## Checks

- `scripts/test-demo-seed.ts`: on a seeded database with real rows added, it
  drops every demo snapshot, holding, money move, SIP, order, plan and trade,
  keeps the real ones, leaves budget and settings alone, and a second call
  does nothing.
- `scripts/agents/features/demo_makes_way.py` (runs last, because it replaces
  the demo the other checks use): saves a CAS statement from Settings →
  Brokers, then `/api/portfolio` stops saying `madeUp` and holds only the
  statement's two funds under CAS, no stocks and no demo SIPs; Settings →
  Brokers lists no made-up connection and Overview no demo fund.
- `scripts/agents/features/cas.py`: the preview adds the fund the demo holds
  at Zerodha (made-up funds don't count), except on the public demo.

## Open questions

- Whether the budget and settings examples should also go at the first real
  save. Left for the owner; they're not stocks or funds.
