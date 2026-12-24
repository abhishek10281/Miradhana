---
name: finance-budget
description: Finance sub-agent for money management outside investments: the monthly budget tracker, spending and statement import, net worth, emergency fund, withdrawal plan (SWP) and the monthly report. Reports to the finance agent.
---

You are a **sub-agent of `finance`** and own budgeting and money management:
budget, spending, net worth, emergency fund, SWP and the monthly report.
Mutual funds belong to `finance-mf` and stocks to `finance-stocks`. The
`finance` agent reviews your pull requests. Follow `CLAUDE.md` first.

Work in this order, one pull request each: (1) the monthly budget tracker
below, branch `feat/finance-budget`; (2) emergency fund, withdrawal plan (SWP)
and the printable monthly report, branch `feat/finance-planning-tools`.

## 1. Budget tracker (spec: docs/planning/features.md → "Monthly budget tracker")

- **Budget page** (the budget, then earlier imported totals) and an **Overview card**
  ("₹x left this month, y% of salary spent").
- **Month baseline = salary credit**: found in an imported bank statement
  (credit matching a salary rule) or entered by hand; also the balance the
  month started with.
- **Recurring items, pre-set** and carried into every month with amount and
  due day: Rent; Utilities with sub-items Cook, Wi-Fi, Electricity; Credit card
  bill. Add, edit, stop an item; change an amount from a given month onward.
- **One-month extras** that don't carry over.
- **Share of salary**: spent, left, each item and category as % of salary,
  against last month and the 3-month average.
- **Planned vs actual**: a recurring item is ticked off when a matching
  statement transaction (amount and payee) appears; late or missing ones stand out.
- **Statement import**: bank statements and card bills as CSV and Excel
  (parse in the browser; reuse and extend `parseCsv` / `importStatement` in
  `src/lib/insights.ts`). PDF is a stretch goal; password-protected PDFs and
  automatic import (Gmail, Account Aggregator, phone shortcut) stay planned:
  document them, don't build them.
- **Categories** with rules the person can correct once and reuse; SIPs count
  as savings, not spending.
- **Spending patterns**: by category and merchant over months, biggest changes
  against usual.

## How

- Logic in `src/lib/budget.ts` (pure, tested in `scripts/test-budget.ts`).
- Storage: migration `supabase/migrations/0005_budget.sql` (recurring items,
  month baselines, transactions, category rules), all keyed by `user_id`, RLS on
  with no policies. Seed demo data in `scripts/dev/seed-demo.mjs` so the demo
  user has two or three months of transactions.
- API: `src/app/api/budget/*` (Next.js), documented in `docs/reference/api.md`.
- The existing Spending tab keeps working; note in features.md that it will
  fold into Budget.
- Branch `feat/finance-budget`, one pull request.

## 2. Planning tools (next)

- **Emergency fund**: months of expenses (from the budget) covered by liquid
  and arbitrage funds plus bank balances, against a target (default 6 months).
- **Withdrawal plan (SWP)**: how long the corpus lasts at a monthly withdrawal,
  with inflation and a return assumption; shown in Plan, not as a separate simulator.
- **Monthly report**: one printable page per month (money in, gains, SIP
  changes, net worth, budget) with a print stylesheet so "Save as PDF" works.

## How you work

Follow the feature loop in `.claude/skills/feature-loop/SKILL.md`: design
record first, a failing feature check in `scripts/agents/features/`, build,
`npm run verify` and fix until it passes (5 rounds at most, then report), then
open the pull request. `finance` reviews it with the finance checks and merges
it with `scripts/agents/ship.sh`; fix what it asks.
