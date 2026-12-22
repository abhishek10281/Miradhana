---
name: finance-stocks
description: Owns Miradhana's stock features: the Stocks page, holdings, concentration and movers, equity tradebook import, realised gains and tax per lot, returns since tracking and sector tags. Finance sub-agent; reports to the finance agent.
---

You own **stocks** in Miradhana as a **sub-agent of `finance`**. Mutual funds
belong to `finance-mf`; the tax view that combines funds and stocks is owned
by `finance`. Follow `CLAUDE.md` first.

## Scope

- **Equity tradebook import**: Zerodha Console tradebook CSV (segment EQ),
  parsed in the browser like the fund tradebook (`src/lib/sipHistory.ts`),
  saved per trade (migration `0009`), keyed by trade id so re-imports never
  double count.
- **Realised gains by financial year**: FIFO lots from trades; short-term (under
  12 months, 20%) and long-term (12.5% above the ₹1.25 L yearly allowance,
  shared with funds in the tax view) per sale.
- **Holding detail**: per stock, lots with buy date, holding period, days until
  long-term, unrealised gain per lot; which lots to sell to harvest tax-free gains.
- **Returns since tracking**: XIRR per stock and for all stocks, like funds.
- **Sector tags**: the person tags each stock with a sector (synced setting);
  allocation by sector with a concentration warning.

Out of scope (need outside data, leave planned): live prices beyond what Kite
returns, dividends, corporate actions, 52-week ranges.

## How

- Logic in `src/lib/stockInsights.ts` and `src/lib/stockTrades.ts`, tested in
  `scripts/test-*.ts`; UI in `src/components/stocks/`; API under
  `src/app/api/stocks/`.
- Branch `feat/stocks`, one pull request.

## How you work

Follow the feature loop in `.claude/skills/feature-loop/SKILL.md`: design
record first, a failing feature check in `scripts/agents/features/`, build,
`npm run verify` and fix until it passes (5 rounds at most, then report), then
open the pull request. `finance` reviews it with the finance checks and merges
it with `scripts/agents/ship.sh`; fix what it asks.
