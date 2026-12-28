# Miradhana features

Every feature and where it stands: done, in progress or planned. Done features
are described in full further down, by area. Update this file in the same pull
request that changes a feature.

✅ done and live · 🚧 in progress, on a branch or in an open pull request · 📋 planned, not started ·
🔑 needs a key, an account or a setting to switch on · 🔌 needs an outside data source

**Contents:** [At a glance](#at-a-glance) · [In progress](#in-progress) · [Planned](#planned) ·
[Plan a new feature](#plan-a-new-feature)

**Done, in detail:** [Finance](#finance) · [Stocks](#stocks) ·
[Overview and app-wide](#overview-and-app-wide) · [Brokers and accounts](#brokers-and-accounts) ·
[Self-hosting](#self-hosting) · [Platform](#platform)

---

## At a glance

| Area | ✅ Done |
| --- | --- |
| Plan | SIP simulator (what SIP do I need, can my SIP get me there), the road ahead, saved plans to compare |
| Mutual funds | NAV history and trailing returns, XIRR, rebalancing, SIP history, checks and calendar, before you sell (ELSS lock-in, exit load), SWP and STP plans, FI year |
| Stocks | Concentration and sector warnings, movers, tradebook import, lots, realised gains, tax-free gain harvesting, returns |
| Money | Net worth, monthly budget with statement import, income tax under both regimes, salary slips |
| Overview | Morning card, alerts, weekly review, by-broker split |
| Ask | Ask box on every page, 24 ready-made questions, typed questions with a local model |
| Brokers | Zerodha (quick connect or own app), INDmoney, Groww and Angel One by file, CAS statement, one portfolio with a pill per broker |
| Look | The owner's logo, gold and blue theme by day and night, the landing page's coloured cards on every page, long pages split into tabs, a public landing page with a goal planner |
| Data and sign-in | Built-in database, Supabase, your own Postgres, MySQL, MariaDB or SQLite file, encrypted secrets, Google sign-in with invites by email, a database of their own for each invited person, the demo at `/demo`, export and deletion |
| Self-hosting | Runs with no settings, modules and data sources to switch on, one-command migrations, setup check, guide |

## In progress

| Feature | What it does | Pull request | Left to do |
| --- | --- | --- | --- |
| Google sign-in on the live site 🔑 | Sign-in and the demo at `/demo` are done, and sign-in is switched on (checked 24 Dec 2026). | [#24](https://github.com/abhishek10281/Miradhana/pull/24), merged | A first real sign-in, and the newest migrations on the live database ([steps](../self-hosting.md#3-hosted-for-several-people)) |

## Planned

Nothing here is started. In the finance table, the rows that would change the most
decisions come first. To take one on, follow [Plan a new feature](#plan-a-new-feature).

### Planned: finance

| Feature | What it would do | Waits on |
| --- | --- | --- |
| Capital gains import | Import Kite's tax P&L or a CAMS or KFintech statement for real purchase lots: exact long and short-term split, ELSS unlock dates per instalment, tax-loss harvesting with real numbers. | Real file layouts |
| AIS import | Salary, interest, dividends and TDS from the Annual Information Statement, to cross-check the Tax tab. | Real file layouts |
| Benchmark comparison 🔌 | Each fund against its category average and index (Nifty 50, Midcap 150, Smallcap 250): ahead or behind, by how much. | Fund data (roadmap phase 3) |
| Expense ratio and plan check 🔌 | Expense ratio per fund, yearly cost in ₹, and a flag on any Regular plan with what switching to Direct would save. | Fund data (roadmap phase 3) |
| Fund overlap 🔌 | Stocks the funds share, from the monthly overlap figures AMCs must publish under SEBI's 2026 categorisation rules, or from each fund's holdings. | SEBI's data (no start date yet) or roadmap phase 3 |
| Emergency fund | Months of expenses covered by liquid and arbitrage funds plus bank balances, against a target (e.g. 6 months). | Nothing |
| Withdrawal plan for everything | After FI: how long the whole corpus lasts at a monthly withdrawal, with inflation. Each fund's own SWP is done. | Nothing |
| Monthly report | One page each month: money in, gains, SIP changes, net worth, budget; download as PDF. | Nothing |
| SWP and STP on demat units | Track SWP and STP set up on fund units held in demat (SEBI: unit-based mandates by 31 Jan 2027, amount-based by 30 Apr 2027), next to the Coin plans already tracked. | Zerodha supporting it |
| Family view | Combine your and a partner's portfolios (each signs in separately and opts in). | Google sign-in live |

### Planned: budget

| Feature | What it would do | Waits on |
| --- | --- | --- |
| PDF statements | Read PDF statements and card bills, including password-protected ones (the password used once to open the file, never stored). | Nothing |
| Old Excel (.xls) | Read the older binary Excel format some banks still export (today: save as .xlsx or CSV). | Nothing |
| Statement emails | Read bank and card statement emails (Gmail) and import the attachments. | A Google permission 🔑 |
| Account Aggregator 🔌 | Consented bank data through a licensed provider (RBI framework). The cleanest source. | A provider account 🔑 |
| Phone shortcut | An iOS Shortcut that forwards bank SMS or notifications to a personal import link. | Nothing |

### Planned: stocks

| Feature | What it would do | Waits on |
| --- | --- | --- |
| Dividends, bonus issues and splits, 52-week ranges 🔌 | Dividends count in returns, bonus issues and splits correct the lots, and the 31 Jan 2018 price grandfathers older purchases. | A data source beyond Kite holdings and the tradebook |

### Planned: brokers

| Feature | What it would do | Waits on |
| --- | --- | --- |
| One MCP server for your brokers | Ask about every connected broker, file and saved holding from Miradhana's own screen or from Claude, through the same read-only tools. Feature list and slices: [specs/broker-mcp-router.md](../specs/broker-mcp-router.md). | The owner's go-ahead |
| Angel One live | Connect through SmartAPI instead of uploading the holdings file. | An API key 🔑 |
| Summary and demat CAS | Read the other two kinds of CAS statement. | Nothing |

### Planned: Ask, alerts and phone

| Feature | What it would do | Waits on |
| --- | --- | --- |
| Ask, next steps | Goal questions ("what SIP gets me to ₹1 Cr by 2035?"), tax, rebalancing, speaking a question, and typing one from the ask box on any page. Design: [specs/ask-miradhana.md](../specs/ask-miradhana.md). | Nothing; a hosted model waits for the owner |
| Alerts on the phone (web push) | The same alerts as a phone notification once a day. Steps: [Phone notifications](#phone-notifications-planned). | VAPID keys 🔑 |
| Daily Kite reminder | Phone notification after 6 AM to log in to Kite. | Alerts on the phone |
| Works offline | The home-screen app opens with the last snapshot when offline; app badge when Kite needs a login. | Nothing |

### Planned: self-hosting and platform

| Feature | What it would do | Waits on |
| --- | --- | --- |
| Two syncs at once | Keep two syncs of one person apart, so two open tabs can't each save the same change ([known limits](../reference/system-design.md#11-known-limits)). | Nothing |
| Sign in, connect, then switch the demo off | One guided path for a new person: sign in with Google, connect a broker in Settings → Brokers, and switch the demo data off from the app itself instead of with `MIRADHANA_DATA_SOURCES`. Asked for by the owner on 23 Dec 2026. Design notes: [specs/sign-in.md](../specs/sign-in.md#open-questions). | Google sign-in on the live site |
| Databases on your own computer | An invited person pastes a localhost address on a hosted Miradhana and runs a small helper program that links the two. Approved by the owner on 24 Dec 2026. Design notes: [specs/personal-databases.md](../specs/personal-databases.md#open-questions). | A speed trial |
| Copy data between databases | Move what you have into a newly connected database. Design notes: [specs/any-sql-database.md](../specs/any-sql-database.md#open-questions). | Nothing |
| Deploy button | One-click Vercel deploy that asks for each variable. | Nothing |
| Docker image for the app | Run Miradhana with a data volume with one `docker run`. | Nothing |
| Branch protection | GitHub itself refuses direct pushes to `main`. Free now that the repository is public. | The owner switching it on 🔑 |

### Planned: fund data, optimizer and Kite Order Assistant

Planned in detail in [roadmap.md](roadmap.md). Decisions
[0008](../decisions/0008-python-optimizer-service.md) and [0009](../decisions/0009-fund-data-database.md)
are proposed and wait for the owner.

| Feature | What it would do | Waits on |
| --- | --- | --- |
| [Scaling first](roadmap.md#scaling-first) | Public fund data in its own Postgres, a Python optimizer service, scheduled jobs. | Decisions 0008 and 0009 |
| [Phase 3. Fund data](roadmap.md#phase-3-mutual-fund-data-infrastructure) 🔌 | Every scheme with daily NAVs since 2006, TER, AUM, riskometer, holdings; daily sync and freshness shown. | Scaling first |
| [Phase 4. Fund Discovery](roadmap.md#phase-4-fund-discovery-and-screening) 🔌 | Screen the whole universe on rolling returns, risk, cost, overlap and correlation. | Phase 3 |
| [Phase 5. Portfolio Optimizer](roadmap.md#phase-5-portfolio-optimizer) | Minimum-risk weights for the goal's required return, as SIPs per fund, checked out of sample. | Phase 4 |
| [Phase 6. Scenario Comparison](roadmap.md#phase-6-scenarios-and-stress-tests) | Current vs optimized vs risk profiles; stress tests, historical windows and Monte Carlo. | Phase 5 |
| [Phase 7. Saved plan versions](roadmap.md#phase-7-saved-plans-and-tracking) | Versioned and approved plans, actual vs planned SIPs, export. Saving, duplicating and comparing plans is done. | Phase 5 |
| [Phase 8. Kite Order Assistant](roadmap.md#phase-8-kite-order-assistant-and-prompt-generator) | Change planner, Prompt Generator for a local Kite MCP agent, verification against the broker (Kite can't place fund orders today). | Phase 7 |

**Skipped by the owner:** SQL Server as a database (24 Dec 2026) and MongoDB (23 Dec 2026).

## Plan a new feature

1. **Not sure yet?** Write the idea in [research.md](research.md) until the open questions are answered.
2. **Decided:** add a row to its table under [Planned](#planned):

   ```md
   | Feature name | What a person could do with it, in a sentence or two. | Nothing, or what has to happen first |
   ```

3. **Before building:** copy [specs/TEMPLATE.md](../specs/TEMPLATE.md) to `docs/specs/<feature>.md`, list it in
   [README.md](../README.md#feature-design-records), and link it from the row. Several phases? Put them in [roadmap.md](roadmap.md).
   A choice between real alternatives gets a record in [decisions/](../decisions/README.md).
4. **Building:** move the row to [In progress](#in-progress) with its pull request and what is left.
5. **In the pull request that finishes it:** delete the row, describe the feature under its area below with a ✅ heading, add it to
   [At a glance](#at-a-glance), and set its design record to "Shipped (PR #…)". If part of it is left, that part stays a planned row.

---

# Done, in detail

One heading per finished feature, then how it works.

## Finance

APIs (read from the database, signed-in user only): `GET /api/finance/insights`,
`/networth`, `/spending`, `/scenarios`, `/returns`, `/history`, `/sip-history`, and `/api/budget/*`.
See [api.md](../reference/api.md).

### ✅ Finance as separate modules: Overview, Plan, Insights, Budget, Tax, History

- **Overview** (`/overview`) opens first, in three tabs. **Summary**: money put in, worth today, gain, monthly SIPs, then
  today, alerts, the month's budget and the weekly review. **Net worth**: assets and loans. **Holdings**: by broker,
  every mutual fund (sortable, SIP and purpose editable, split by purpose, a detail row with NAV history) and stocks in one line.
- **Plan** (`/plan`): the SIP planner below. **Insights** (`/insights`), in four tabs: Returns (with rebalancing and the FI year),
  SIPs (checks and calendar), Before you sell, and Withdrawals (SWP and STP plans). **Tax** (`/tax`), in three tabs: Estimate (below), Salary slips and Gains. **Budget** (`/budget`): the budget and earlier imported totals. **History** (`/history`), in two tabs: SIPs by year, and Money in and out.
- Each is a module in `src/lib/modules.ts`: the install can switch it off (`MIRADHANA_MODULES`) and each person can hide it from their menu.
- Each card says what it counts: Overview's totals are funds + stocks; Plan, Rebalancing and Financial
  independence count mutual funds only (a **Mutual funds** label, and Plan says how much in stocks isn't counted);
  Returns since tracking counts both (**Funds + stocks**).

### ✅ Plan: snapshot, SIP simulator, road ahead, saved plans

How every number is worked out: [projections.md](../reference/projections.md).

- **Portfolio snapshot** (actual): money put in, market value, unrealised gain and today's monthly SIP, with where
  each SIP comes from (Kite SIPs or typed in by you; never guessed from holdings).
- **SIP simulator** (proposed). A read-only line says where it starts: money put in and today's SIP from your saved SIPs.
  Projections always start from the money put in and add returns monthly (no toggles for either). Two questions:
  - **What SIP do I need?** Target, reach-by month and return (8 / 10 / 12% or custom, styled like every
    segmented control): the SIP needed a month, today's SIP and the extra, money put in and returns by then, and
    the shortfall at today's SIP with the month it would get there. Step-up, SIP start month, lump sum and rates
    by fund type sit under **More options**.
  - **Can my SIP get me there?** Monthly SIP (Kite's, editable, "Use Kite's" to reset), target and reach-by
    month; a return slider (0–15%, with 8/10/12% shortcuts) with a live readout of where the SIP gets by the
    date and when it reaches the target. Two solved answers side by side: the **return needed** by the date
    (flagged as not realistic above 15%) and when money put in alone gets there.
  - Both questions, the chart, saved plans and the road ahead use the same SIP schedule: yearly and per-fund
    step-ups plus Fine-tune changes and single months, so changing any of them updates everything.
- **Cards, in order of priority**: snapshot, the question and its answer, the chart, Fine-tune (closed), saved
  plans, the road ahead.
- **The simulation chart** under each answer draws the same series the answer is worked out from: the main
  line, a comparison (today's SIP, or the return needed), money put in dashed with the returns shaded, the target
  and reach-by month, a dot and month where each line reaches the target, and the gap at the date. A caption
  built from the settings, a legend, a tooltip with every line, and a **Table** view by year of the same series.
- **The road ahead**: when the plan's worth first crosses each mark from ₹50 L to ₹10 Cr over 20 years, from
  the same numbers as the answers.
- **Fine-tune** (closed): changes for a stretch of months, single months, a step-up per fund, the month-by-month
  table, and warnings for unusual contributions (over 3× the usual SIP, ₹0 months, step-ups above 25%).
- **Saved plans**: save under a name, open, duplicate, delete, and compare two side by side with what each comes
  to today. Synced across devices.
- **How this is worked out**: a short explanation under the answers.
- The return set here is the one the FI year in Insights and SWP use.

### ✅ Fund NAV history: chart, trailing returns and XIRR from day one

- Overview → Mutual funds → *NAV history and returns* under a fund opens a detail row.
- NAV chart over 1, 3 or 5 years or since launch, and the fund's 1, 3 and 5-year returns (per year), from
  public NAV data (mfapi.in, no key), fetched by Miradhana's server and kept for a day.
- Your XIRR in the fund from the first saved purchase, when the saved orders explain every unit you hold
  (otherwise it says why: import older Console tradebooks in History).
- Each fund is matched to its AMFI scheme code by ISIN (Kite's fund id); when no scheme matches, you pick it
  from a name search once. The choice is a synced setting (`fundSchemeCodes`); no table.
- When mfapi.in doesn't answer, the row says so and everything else works.

### ✅ Returns since tracking: gain and XIRR per fund and overall

- Worked out from the money-in and money-out log that starts when Miradhana first saw the portfolio.
- Annualised figures appear after 90 days; Kite doesn't share purchase dates from before tracking began.

### ✅ Rebalancing nudges: where new SIP money should go

- Set a target equity, debt and gold split.
- Shows the drift and how to point this month's SIPs to close it, without selling.

### ✅ FIRE tracker: your FI number and the year you reach it

- In Insights. FI number from monthly expenses, a withdrawal rate and inflation.
- The year the projection, starting from money invested, crosses it, with SIPs stepping up as set in Plan.

### ✅ Tax for the year: an income tax estimate for this financial year, under both regimes

- **Tax** tab (it replaces Insights' "Tax view"). The year's tax under the new and the old regime side by
  side, the lower one marked; what's paid (TDS and advance tax), what's still due or refundable, and the next
  advance tax instalment.
- **Capital gains from your records**: stocks from the imported equity tradebook; funds from the saved orders,
  each sale matched to the oldest units first and sorted by how it's taxed (equity short-term 20%, equity
  long-term 12.5% above ₹1.25 L, gold and older debt long-term 12.5%, newer debt at your slab). The tax-free
  long-term room left, and notes when records are incomplete (units with no purchase on record, a fund sold in
  full treated as equity).
- **Salary slips**, saved per year: each slip names its employer and the months it covers ("Add another slip" asks
  for both), with that month's gross, basic, HRA, employee PF, professional tax, TDS, employer NPS and in-hand (net) pay.
  Each slip shows its in-hand pay a month, and the card the year's take-home and its share of gross. A slip's
  PDF can fill the figures: it's read on the device with pdf.js (password-protected slips too), never uploaded or
  kept, and every figure stays editable. The year adds up across employers; a month can't have two slips at the
  same employer; months between slips with none are flagged; with more than one employer, a note says whether
  their TDS together covers the year's tax. Slips give the gross salary, salary TDS, employer NPS, PF (into 80C)
  and professional tax (old regime, up to ₹2,500).
- **Your figures**, saved per year: gross salary when there are no slips (Form 16 or AIS; budget salary is
  take-home, so not used), interest, dividends, gains booked elsewhere, other TDS, advance tax paid, employer NPS,
  and old-regime deductions.
- **Advance tax**: the four dates (15 Jun, 15 Sep, 15 Dec, 15 Mar at 15/45/75/100%) with what's due by each,
  paid up or short; not needed when tax after TDS is under ₹10,000.
- **How it adds up**: the working line by line. Rules are FY 2026-27: new regime nil to ₹4 L then 5–30%, ₹75,000
  standard deduction; old regime nil to ₹2.5 L then 5/20/30%; the 87A rebate only against slab tax (tested on
  total income including gains, the cautious reading); surcharge from ₹50 L (capped at 15% on gains), 4% cess.
  Review after each Union Budget.
- **Unrealised gains**: equity gains not sold yet and ELSS lock-in, moved from Insights (the per-fund lots stay in Insights → Before you sell).

### ✅ SIP history by financial year: every fund, every month, April to March

- In History. Year picker, a fund × month grid, monthly and yearly totals.
- Missed instalments are highlighted (months with no buy for a fund that runs as a SIP).
- A fund counts as a SIP if Kite marked the order as one or it was bought in 3 or more months.
- New orders are saved on every sync with your own Kite app (Kite only keeps the last 7 days).
- Past years: import the Zerodha Console tradebook CSV; importing the same file twice changes nothing, and an order already captured from Kite (same fund, day and units, under a different id) counts once.
- Months without orders fall back to the money-in log, shown in italics.

### ✅ SIP checks: a missed instalment doesn't go unnoticed

- Flags an active SIP with no instalment seen for over 35 days.
- Lists recent SIP changes (started, changed, paused, stopped).

### ✅ SIP calendar: what debits when, and what to keep in the bank

- In Insights → SIPs. The day each running SIP debits, the month's total and how much still has to be in the bank this month.
- Days come from your own setting, or from the SIP's first saved order.

### ✅ Before you sell: lock-in, exit load and tax per fund

- In Insights → Before you sell. Per fund: units still in the 3-year ELSS lock-in, units under the exit load you set,
  and what selling everything that can be sold today would cost.
- Purchase lots come from the saved orders.

### ✅ SWP and STP plans: withdrawals and transfers, with the ELSS lock-in checked

- In Insights → Withdrawals and transfers (SWP/STP). An SWP takes ₹X (or N units) out of a fund each
  month on day D; an STP moves ₹X from one fund to another. Start date, optional end, pause and resume.
- Next date per plan, and how many months the fund lasts at that amount, starting from the money put in
  (not today's value) at the return set in Plan → Fine-tune for the fund's type (stated on the plan);
  a units plan counts whole instalments of the units held.
- ELSS funds: units free to sell today and on each of the next instalments (each purchase is locked 3 years,
  from the saved orders), with a warning when an instalment would need locked units or more than is held.
- Tax: the long- and short-term gains the year's remaining instalments book, at today's NAV, and the tax
  after what's left of the ₹1.25 L long-term exemption (12.5% long-term, 20% short-term).
- Recording: redemptions and switches from Zerodha Coin's order history, read in the browser by a Claude
  session and sent to `POST /api/finance/coin-ingest` with the Kite sync token (steps in
  [api.md](../reference/api.md) and `.claude/agents/finance-kite-sync.md`), or typed in, or pasted as a table. Each
  order is saved once; recording again adds nothing. They're tied to their plan and also listed in History.
- Needs migration `0009_mf_swp_stp.sql`; until then the section says so and the rest of the page works.

### ✅ Net worth: everything you own minus what you owe

- Add EPF, PPF, bank, gold, property and loans by hand.
- Net worth = Kite portfolio + those assets − loans.

### ✅ Spending: one tab for the budget and earlier spending totals

- Statements are imported once, through the budget tracker below.
- Monthly totals from the earlier card-statement import stay visible (read-only, removable) under the budget.

### ✅ History: snapshots, money in and SIP changes over time

- Invested and value over time, money put in per month, every SIP change, edits to settings.

### ✅ Monthly budget tracker: salary in, fixed bills set, see where the rest goes

Budget, plus a "This month" card on Overview
("₹x left, y% of salary spent"). One month at a time, starting from your setup
(salary and fixed costs) and mostly filled in from statements. API: `/api/budget/*`.

- Three tabs: **This month**, **Transactions** and **Setup**.
- **Your setup, on the Setup tab** (what you plan; "Bills this month"
  on the first tab shows what got paid):
  - **Salary set once**: one monthly amount (with the day it's usually
    credited) that holds for every month until you change it. A hike from a
    later month keeps earlier months as they were. "Left this month" always
    has a number. For one month you can still enter a different salary (a
    bonus) and the opening balance; without a fixed salary, the salary credit
    found in the bank statement is used.
  - **Fixed monthly costs, as granular as you like**, in groups with
    subtotals. Starter list (fill in what applies, delete the rest):
    - Home: Rent, Home loan EMI, Maintenance
    - Family: Parents
    - Utilities: Cook, Wi-Fi, Electricity, Gas, Water, Mobile
    - Subscriptions: Streaming, Gym
    - Insurance: Health insurance, Term insurance
    - Credit card bill (listed for its due date; not counted as fixed, since
      what's bought on the card is variable spending)
  - Edit in place: amount (from the month shown onward), due day and name;
    under "More": category, the words that find it in a statement, its group,
    stop after a month, delete. Add items to a group in one line, add, rename
    or delete groups, and "Add suggestions" brings back starter items you
    don't have yet (a lone Rent moves under Home).
  - **Salary − fixed costs = what's left for spending and saving**, with
    fixed costs as a share of salary.
  - Categories include Home loan, Family, Insurance and Subscriptions.
  - Needs migration `0008_budget_setup.sql` for the fixed salary and empty
    groups; before it's applied the salary is saved month by month.
- **The balance the month started with** comes from the statement's balance
  column, or by hand for that month.
- **Extras for one month only** (a wedding gift, a repair), ticked off when paid.
- **Share of salary**: left, spent, saved and still due; each category and item
  as a % of salary, against last month and the average of the previous three months.
- **Planned vs actual**: an item is ticked off when a statement line has one of
  its payee words (or the same amount and category); paid more than 3 days after
  the due day shows as late, unpaid ones as due, overdue or not paid. Cash
  payments: Mark paid.
- **Statement import**: bank statements and credit card bills as CSV or Excel
  (.xlsx), read in the browser with a preview before saving. Importing the same
  file twice adds nothing.
- **Categories** (food, groceries, shopping, travel, bills, rent, household,
  card bill, transfers to self, investments, income...) from built-in rules;
  correct a line once and choose "always" to save a rule that re-categorises
  that merchant now and in future imports.
- **SIPs count as savings**, not spending. With card purchases imported for a
  month, the card bill payment counts as moving money, so nothing is counted twice.
- **Spending patterns**: by category month by month, top merchants against
  their usual amount, and the biggest changes against usual.
- **Privacy**: statement lines stay in your own database; files are read on
  your device.

### ✅ Alerts: a fund down, drift past the band, a missed SIP, an overdue bill

An **Alerts** card on Overview → Summary and a count on the Overview link in the
menu (side menu and phone tab bar). Worked out in the browser from data Miradhana
already loads (the portfolio, `/api/finance/history`, `/api/budget`); logic in
`src/lib/alerts.ts`, tested in `scripts/test-alerts.ts`.

- **A fund down more than X%**: worth X% less than the money put in it (Kite's
  invested amount, not a past peak or yesterday's value). Default 10%.
- **Drift past the rebalancing band**: a fund type more than N points off the
  target split from Insights (default 5, the same band Insights uses, so both
  agree), with where to send this month's SIPs. Needs a target split.
- **A missed SIP**: a running SIP with no instalment for over 35 days (the
  Insights SIP check).
- **An overdue bill**: a fixed budget item past its due day plus the budget's
  three grace days and not paid.
- Each alert links to where you act on it, and can be **snoozed** for a day or a
  week or **dismissed** (with Undo). A dismissed alert stays away until the
  situation is a new one: a fund still down or the split still off comes back the
  next month; a SIP alert comes back only after a new instalment and a new miss;
  a bill, next month.
- **Settings → Alerts**: each rule on or off, the % and the band, and "bring back
  dismissed alerts". Rules and dismissals sync across devices (`alertRules`,
  `alertDismissals` in `app_state`); no new table.

#### Phone notifications (planned)

Not built 🔑. They fit the free tiers (Vercel Hobby
runs a cron job once a day; Web Push itself is free) but need keys, a service
worker and a table, so they wait for a pull request of their own:

1. `npx web-push generate-vapid-keys`; set `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:you@example.com`) and
   `CRON_SECRET` in Vercel (Production and Preview).
2. A migration with the next free number (MEMORY.md lists it), `<number>_alerts.sql`: `push_subscriptions (user_id, endpoint primary
   key, p256dh, auth, created_at)`, re-runnable, RLS on with no policies.
3. `public/sw.js` with a `push` handler (show the notification) and a
   `notificationclick` handler (open `/overview`); register it from the layout.
4. `POST/DELETE /api/alerts/subscribe` (save or remove this browser's
   subscription, `requireUser()`), and a "Notify me on this device" switch in
   Settings → Alerts.
5. `GET /api/cron/alerts` checking `Authorization: Bearer $CRON_SECRET`: for
   each person with a subscription, build the inputs on the server (latest
   snapshot, `sips`, `investments`, this month's budget, `app_state` keys
   `targetSplit`, `alertRules`, `alertDismissals`), run `activeAlerts` and
   `visibleAlerts` from `src/lib/alerts.ts`, and send one notification
   summarising new alerts with the `web-push` package. Remove subscriptions
   that answer 404/410.
6. `vercel.json`: `{"crons": [{"path": "/api/cron/alerts", "schedule": "30 2 * * *"}]}`
   (08:00 IST; Hobby allows one run a day).
7. On iPhone, push works only for Miradhana added to the Home Screen (iOS 16.4+).

---

## Stocks

Three tabs: **Holdings** (key figures, today's movers, every holding), **Mix** (concentration, sectors, gain by
holding) and **Trades and tax** (everything from your tradebook).

API: `GET /api/stocks/insights`, `/api/stocks/trades`, `POST /api/stocks/trades/import`, `GET /api/stocks/tax?fy=`.

### ✅ Concentration: how much of your stocks sits in each holding

- Share of each holding, value and gain.

### ✅ Gain by holding: each stock's gain on cost, best first

A diverging bar per holding (gains right of zero, losses left) with the gain in rupees under the %.
One scale from the biggest loss to the biggest gain, so the bars use the whole width; one continuous
zero line; small moves still show as short bars.

### ✅ Concentration warnings: when one stock is too big a bet

- Warns when one stock is over 15% of stocks, or stocks are a large share of everything.

### ✅ Today's movers: what moved in your holdings today

- Biggest gainers and fallers by day change.

### ✅ Sector tags: allocation by sector with a concentration warning

- You tag each stock with a sector (suggestions offered, any name allowed); synced across devices (`stockSectors`).
- Bars show each sector's share of money put in; a sector over 30% of your stocks gets a warning naming the stocks in it.

### ✅ Equity tradebook import: every trade from a Zerodha Console CSV

- Console → Reports → Tradebook → Equity; the CSV is read in the browser and only segment EQ rows are sent.
- Saved per trade, keyed by exchange, date and trade id, so importing the same file again adds nothing.
- Warns when the trades don't add up to the shares Kite holds (older tradebooks missing, or a bonus or split).

### ✅ Lots held: buy date, holding period and days until long-term per lot

- Shares matched first in, first out; same-day buy and sell is intraday and kept apart.
- Per lot: shares, buy price, money put in, days held, the date it turns long-term (day after 12 months) and the gain at today's price.

### ✅ Realised gains by financial year: short- and long-term per sale

- Each sale split into the lots it used; short-term (12 months or less) and long-term gains per year, intraday shown separately.
- Estimated tax on stocks alone at the rates in `TAX`: short-term losses set off first, ₹1.25 L long-term allowance (less what you entered as already booked), losses to carry forward.
- Sales with no purchase in the imported trades are flagged, not guessed.

### ✅ Book tax-free gains: which lots to sell to use this year's allowance

- Room left = ₹1.25 L − long-term gains from imported stock sales − gains you entered as booked in Insights.
- Suggests shares to sell per stock, oldest lots first (never past a short-term lot), up to the room. Miradhana never places orders.

### ✅ Returns since your first trade: money put in, gain and XIRR per stock and overall

- Every buy is money put in, every sale money back, shares held count at today's Kite price; XIRR after 90 days.

The shared tax view (funds and stocks against one ₹1.25 L allowance) is owned by Finance; stocks expose their numbers through `GET /api/stocks/tax`.

---

## Overview and app-wide

### ✅ Landing page: what a goal takes, before you sign in

- `/`, the main address, for everyone: a visitor sets a goal, the years and a yearly return to assume, and sees the SIP it takes, worked out
  by the same code as Plan, next to the SIP it takes if the money earns nothing.
- A fan of coloured cards shows each part of the app; the sun beside the planner giggles at the best returns, gets angry as they drop, and turns red and explodes when they are really low.
- Five questions the app answers with made-up figures, the brokers it reads, privacy, and common questions.
- Says plainly that Miradhana is a planner, not an adviser, and isn't registered with SEBI. Design record: [specs/landing.md](../specs/landing.md).

### ✅ A database failure never looks like an empty portfolio

When the saved portfolio can't be read, the page says so and offers Try again. A sync saves nothing, so holdings
aren't recorded as sold.

### ✅ Ask box: find a page, an answer, a fund or a stock from anywhere

On top of every page (Ctrl or ⌘ K), with common questions as chips on
Overview. It jumps to what Miradhana already shows; free-form questions go
to [Ask](#-ask-questions-about-your-own-money-answered-from-your-own-data). What you type stays in the browser. Design record:
[specs/redesign.md](../specs/redesign.md).

### ✅ Two themes: white by day, pitch black by night

Gold and blue accents, rounded cards, and small trend lines of worth and
gain on Overview and Stocks. Green and red are used for profit and loss alone,
and a test keeps it that way. See [DESIGN.md](../../DESIGN.md).

### ✅ Coloured cards on every page
The landing page's look inside the app: white cards on a cream page by day, black by night, bigger headings, and each page's
lead figures on one full colour. Each part of the app has its own: Budget gold, Plan navy, SIPs and returns purple, Tax blue,
Stocks black. Overview shows them side by side. Design record: [specs/coloured-cards.md](../specs/coloured-cards.md).

### ✅ Simpler screens: money first, long pages split into tabs

Overview opens with the money put in; warnings are one plain list; Overview, Stocks, Budget, Insights, History and Tax are
split into tabs kept in the address. Design record: [specs/simpler-screens.md](../specs/simpler-screens.md).

### ✅ Logo: sun, star and horizon, "The future over the ground"

The owner's logo in the side menu, on the landing page, and as the browser-tab and home-screen icon.
Shapes and colours: [DESIGN.md](../../DESIGN.md#logo).

### ✅ Morning card: today's numbers and one thing to do

A **Today** card on Overview, under the money put in (logic in `src/lib/overview.ts`, tested in
`scripts/test-overview.ts`; data Miradhana already loads):

- **Change in gain** since the latest snapshot from an earlier day (worth minus
  money put in, so a SIP going in isn't counted as a rise). With live Kite numbers
  and yesterday's snapshot that is today's change; otherwise it says which days.
- **SIPs debiting today**, from the SIP calendar (debit days you set or that
  Miradhana found in your orders).
- **Bills this week**: fixed budget bills overdue or due in the next 7 days.
- **One suggested action**, the first that applies: log in to Kite (session
  ended), a missed SIP, an overdue bill or one due today, money to keep in the
  bank for today's SIPs;
  otherwise "Nothing needs you today". Left out when an alert on the same tab already says it.

### ✅ Weekly review: Monday to Sunday, earlier weeks selectable

Folded at the bottom of Overview → Summary, opening on last week (this week so far and the six
weeks before are in the picker):

- **Money put in** (and taken out) that week, from the money-in log.
- **SIP changes**: started, amount changed, paused, resumed, stopped, step-up.
- **Spent**, with how much of it was fixed bills and how much went to
  investments, from the budget's statement lines (weeks across two months read both).

### ✅ Projections live in Plan

Overview shows today's position only (money put in, worth, gain, SIPs) and points
to Plan. The road ahead sits in Plan and uses Plan's own numbers. The FI year in
Insights uses the shared projection: Plan's step-ups and return (one rate or by fund type) and inflation
from Insights, over 20 years.

### ✅ Ask: questions about your own money, answered from your own data

- **Ask** in the menu (`/ask`, module `ask`) is a full-screen chat: the
  conversation in the middle, the question box fixed at the bottom.
- 24 ready-made questions in five topics (Portfolio, Returns, SIPs, Spending,
  Stocks) work on every install with no model. Tap one, or type a few words and
  the box finds the one that fits. More are offered after each answer.
- With a model run by [Ollama](https://ollama.com) on the same machine or
  private network (`MIRADHANA_ASK_ENGINE=local`), type any question and follow
  up. Nothing leaves the network and there is no fee.
- The model only picks what to look up. Miradhana works out every figure, and
  leaves out any sentence with a number that isn't one of them.
- **Figures used** fold out under each answer with their date and page. Chats aren't
  saved. It never recommends buying or selling.
- Design: [specs/ask-miradhana.md](../specs/ask-miradhana.md).

### ✅ Account menu: name, settings, theme and sign-out in one flyout

- Bottom of the side menu (in More on phones); Settings left the main menu.

### ✅ Undo: take back the last change

- Deletes and ticks show an Undo toast.

### ✅ Settings sync: the same settings on every device

- Planner settings, menu choices and preferences are saved to your database and kept in history.

---

## Brokers and accounts

### ✅ Google sign-in with invites: only people you invite get in

- **Sign in with Google** on the landing page opens Google in a pop-up (in the same tab on a phone); Miradhana holds no passwords. Owners invite by email; everyone else
  is turned away. Off until its four settings are filled in ([self-hosting.md](../self-hosting.md#set-up-google-sign-in)).
- A signed-in person starts with their own empty portfolio, never the demo's made-up one.
- Half set up, the app serves nothing and names the settings it still needs (since 23 Dec 2026).
  Design: [specs/sign-in.md](../specs/sign-in.md).

### ✅ Each invited person's own database: Miradhana runs the service, they keep the data

- An owner invites by Google email; the invitation is written and opens in Gmail or a mail app, ready to send.
- The invited person signs in and pastes a MySQL, MariaDB or Postgres connection string in Settings → Database.
  Miradhana makes its tables there. Until then nothing of theirs is shown or saved.
- Their holdings, budget and settings live only in that database. Miradhana keeps the connection string, encrypted.
- When the database doesn't answer, the app says so and why, instead of showing an empty portfolio.
- `MIRADHANA_SHARED_DATABASE=true` keeps everyone in the install's database instead.
  Design: [specs/personal-databases.md](../specs/personal-databases.md).

### ✅ Demo at `/demo`: made-up numbers on the same address as your own

- With Google sign-in on, visitors can open `/demo/overview` (See the demo on the landing page) without an account; everything
  else asks them to sign in. A bar on every page says the numbers are made up.
- It has its own in-memory database and saves nothing. Brokers, owner pages and the install's own model stay shut.
- Every page of the demo has its address under `/demo`, so an address always says whose numbers it shows.
- Signed in, `/demo` offers to sign out first, so your own money and the demo never share a screen.
- Take `demo` out of `MIRADHANA_DATA_SOURCES` to switch it off.

### ✅ Several brokers, one portfolio: Zerodha, Groww, INDmoney, Upstox, FYERS, Dhan, Angel One

- Zerodha by quick connect or your own app, INDmoney (Indian stocks and funds) by signing in on their
  own page, Groww and Angel One by uploading the holdings file they give you (Excel or CSV).
- One portfolio: a broker pill on every fund and stock, a broker filter, and a By-broker card on Overview. Each broker's own logo is in Settings → Brokers.
- Accounts linked inside INDmoney are counted once: a broker you connect directly wins.
- Read-only. Every tool call is checked against a list of read tools, so Miradhana can never place an order.
- Groww's sign-in was tried on 25 Dec 2026 and turns Miradhana away ("Invalid redirect URL"), so its Connect
  uploads the stock holdings statement instead. The file is read in the browser and only the table is sent, without your name or client code.
  A stock held at Groww and Zerodha is one stock, matched by ISIN. The layout comes from public importers; no real file has been tried yet.
- Upstox, FYERS and Dhan (since 26 Dec 2026) sign in on their own page. All three accept the live site and open their
  login page; reading holdings follows their published tool and field names and hasn't been tried with a real account.
- INDmoney was tried on 26 Dec 2026 and refuses the live site's address until it approves it ("Unapproved
  redirect URI"), so Connect says that and names other ways in. A copy on your own computer (`localhost`) is accepted.
- None of the sign-in brokers has connected a real account yet.
- Design record: [specs/brokers.md](../specs/brokers.md).

### ✅ Settings → Brokers: one list, a Connect for every broker

- One row per broker. Connect signs you in, opens the upload, or says what the install is missing.
- The broker's sign-in opens in a pop-up that closes when you're done (since 28 Dec 2026); on a phone it uses the same tab.
- Design record: [specs/brokers-settings.md](../specs/brokers-settings.md).

### ✅ CAS statement import: funds bought anywhere else

- A detailed CAMS or KFintech statement is read in the browser. Only fund rows leave the device, never the PAN.
- Funds a connected broker already holds are left out; the rest are added under a CAS pill.
- Design record: [specs/cas-import.md](../specs/cas-import.md).

### ✅ Kite quick connect: link Zerodha without API keys

- Kite's own sign-in (Kite MCP); holdings and funds, no developer app needed.

### ✅ Own Kite app: full data with your Kite Connect keys

- Adds SIPs and fund orders (for SIP history); keys encrypted in your database.

### ✅ Snapshots: the portfolio saved when it changes

- A live read is written only when something changed: a holding added or removed, units or
  money invested, a SIP's amount or status, or (once a day) the market value. Otherwise nothing
  is written, so the database holds changes, not repeats.
- Miradhana works from the last snapshot when Kite isn't logged in, and money in and out is
  worked out between snapshots.

### ✅ Kite sync token: save Kite pulls without the browser

- Settings → Kite sync token makes a personal token (shown once, stored as a hash) for the
  kite-sync agent or a script to send holdings to `POST /api/portfolio/ingest`.
- Same rule: saved only when something changed. Kite data never goes into files.

---

## Self-hosting

Anyone can run Miradhana with nothing configured, then plug in a database, Google sign-in and Kite as needed.

### ✅ Plug and play: modules and data sources

- Eight modules (`src/lib/modules.ts`): Overview, Plan, Insights, Budget, Tax, Stocks, History, Ask. `MIRADHANA_MODULES`
  picks them for the install; Settings → Modules hides them per person. A module that is off redirects home and its
  API answers 404.
- Five data sources (`src/lib/dataSources.ts`): demo data, manual entry and CSV, Kite with your own app keys, Kite quick
  connect, INDmoney, Upstox, FYERS and Dhan. `MIRADHANA_DATA_SOURCES` (default `demo,manual,kite-mcp,indmoney-mcp,upstox-mcp,fyers-mcp,dhan-mcp` since 23 Dec 2026, so every broker
  that signs in on its own page is one click away); the routes of a source that is off answer 404.
- Holdings CSV import (Settings → Your holdings): paste or upload `type,name,id,category,units,invested,current,sip`, saved as a
  snapshot from source "manual". Logic in `src/lib/holdingsCsv.ts`.

### ✅ Zero-config demo: `npm install && npm run dev`

- With no environment variables: a built-in Postgres (PGlite) in the server process with every migration applied,
  demo data loaded, and one local user with no sign-in. `MIRADHANA_DATA_DIR` keeps it on disk. The first real
  save (a broker, an upload or an import) clears the demo's stocks and funds, and so does switching `demo` off
  (since 23 Dec 2026, [specs/demo-makes-way.md](../specs/demo-makes-way.md)).
- `SUPABASE_URL` works as either of Supabase's pages shows it, with or without `/rest/v1` at the end.
- Connecting a broker says when the database refused to save it, before sending anyone to the broker's page.
- The setup check says so when `SUPABASE_SERVICE_ROLE_KEY` holds the publishable (anon) key, which can't save anything.
- Supabase and Google sign-in switch on with their variables; Supabase without sign-in, or a half set up sign-in, answers 503 unless
  `MIRADHANA_ALLOW_OPEN=true`.

### ✅ Data APIs: every module's numbers as JSON

- `/api/*` for every module, worked out from the database.

### ✅ One app: everything in Next.js

- Pages and APIs are one Next.js app on Vercel; no separate backend to host.
- The FastAPI version of three finance APIs (with Swagger docs) is kept on the `backup/python-backend`
  branch; see [decision 0007](../decisions/0007-next-js-only.md).

### ✅ Supabase stand-in: `npm run db:fake`

- The built-in database with demo data behind a Supabase-compatible API on port 54321, for testing the Supabase path.

### ✅ One-command database setup: `npm run db:migrate`

- Applies `supabase/migrations/*.sql` in order to any Postgres in `DATABASE_URL` (Supabase or plain Postgres),
  each file in its own transaction, and records it in `schema_migrations`; files already recorded are skipped.
- `mysql://`, `mariadb://` and `sqlite:` addresses get `database/<kind>/*.sql` instead. MySQL can't undo a table change, so every file is safe to run again.
- Plain Postgres: creates Supabase's role names first (`supabase/plain-postgres-roles.sql`).
- `--dry-run` lists what would run; `--mark-applied[=0004]` records files on databases set up by hand in the SQL editor.
- Warns when a recorded file was edited later. The connection string is never printed.

### ✅ Settings → Database: connect your own Postgres, MySQL, MariaDB or SQLite, encrypted

- Owners paste a connection string; Miradhana tests it, asks before creating its tables, and switches without a restart.
- The string is encrypted before it's saved and never shown again. Only an install with sign-in, or one marked private, can change it.
- Broker keys and tokens use the same encryption: a key of its own for each secret, sealed by the server's master key. **Encrypt again** finishes a key change.
- Pick the kind of database first and see an example for it; a pasted address picks its own kind, and changing the kind clears the field.
- MySQL 8 and MariaDB 10.6 or newer give the same figures as Postgres, and so does a SQLite file on the server (`sqlite:miradhana.db`). SQL Server was skipped: [specs/any-sql-database.md](../specs/any-sql-database.md).
- Hosts without a disk (Vercel) use `MIRADHANA_DATABASE_URL`. Design record: [specs/secure-settings.md](../specs/secure-settings.md).

### ✅ Setup check: `/setup` shows what's missing and how to fix it

- Owners only (middleware and API). Reached from the account flyout → Setup check.
- Says when the database answers but won't let Miradhana use its tables, as new Supabase projects do until `npm run db:migrate` gives the server access.
- Environment variables present or missing (never their values), database reachable, each migration applied
  (from `schema_migrations`, or by checking its tables), Google sign-in with the redirect URI to register,
  Kite quick connect, the own-app redirect URL and encryption. Each problem has its fix.
- Recent errors (see Error reporting) at the bottom.

### ✅ Self-host guide: fork to first owner in one page

- [self-hosting.md](../self-hosting.md): your own machine with the built-in database, or Vercel with Supabase and Google
  sign-in, with every environment variable explained.

### ✅ Nothing personal in the code

- Owners come from `MIRADHANA_OWNER_EMAILS`; the local user is `you@example.com`; demo funds, stocks and figures are
  invented; docs name no production domain.

---

## Platform

### ✅ Menu from the modules: each install and person sees only what's on

- The menu is built from the modules on for the install, minus the ones the person hid. The server enforces the
  install's choice for pages and APIs.

### ✅ Delivery workflow: branches, checks, then deploy

- Feature branches and pull requests; `main` deploys to Vercel.
- CI: type-check, lint, unused code, unit tests, build, a demo-mode smoke test, migrations, Conventional Commits,
  no AI co-author lines, and the architecture doc kept current.

### ✅ Data export: everything as JSON, holdings and history as CSV

- Settings → Account: everything Miradhana stores for you (every table from the migrations, Kite keys and tokens
  left out), the latest holdings, and the money in/out log. Each export is logged.

### ✅ Delete my account: typed confirmation, every row removed

- Type your email to confirm; removes your rows from every table the migrations create, your audit entries and
  invite, then signs you out. The last owner can't delete themselves.

### ✅ Audit log: sign-ins, Kite, invites, exports and deletions

- Settings → Account → Activity. Owners see everyone's (or only their own); others see their own. Migration `0005`.
- Details are small labels only, never tokens; deleted accounts appear as "deleted account".

### ✅ Error reporting: browser and server errors for owners

- Error boundaries, window errors, unhandled promises and server route errors are saved without a user id;
  emails, long numbers, tokens and query strings are stripped. Owners see the last 50 in `/setup`.

### ✅ Smoke test in CI: every page at desktop and phone width

- `scripts/agents/smoke.py` (Python Playwright) against a build in demo mode: every page at 1440 and 390 px with no
  console errors or sideways overflow. `npm run verify` runs it locally after the other checks.
