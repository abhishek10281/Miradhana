# How Miradhana projects your money

Everything in **Plan** (both questions, their charts, the table by
year, the road ahead and saved plans) uses one model, so the numbers on the page
always agree. Each chart is drawn from the very arrays its answer is worked out
from, never from a separate projection. The code is `src/lib/sipPlan.ts` and
`src/lib/goalSimulator.ts`; the tests are `scripts/test-sip-plan.ts` and
`scripts/test-goal-simulator.ts`.

## Actual and proposed

- **Actual** (the snapshot at the top) comes from Kite: money put in, market
  value, unrealised gain and today's monthly SIP.
- A fund's SIP is either a **Kite SIP** (Kite's own SIP list) or an amount
  **typed in by you** (Overview's fund table). Miradhana never guesses a SIP from
  holdings or past orders.
- **Proposed** is everything you change in the simulator: a different monthly
  SIP, step-ups, changes for a stretch of months, single months, the target,
  the date. Nothing in Plan changes anything on Kite.

## Where a projection starts

Always the **money put in**: what you paid for what you hold, split by fund
type (equity, debt, gold). Gains so far are left out, so a projection never
leans on returns you haven't locked in (you control what you put in, not the
market). Older saved plans that started from today's value open from money put
in.

## Monthly SIPs

- Months count from next month (month 1).
- Each month's SIP is today's SIP (or the amount typed in), stepped up every 12
  months by the yearly step-up (each fund at its own rate where Fine-tune sets
  one, weighted by its share of the SIP).
- A **change** replaces the SIP for a stretch of months; when it ends the SIP
  goes back to the stepped-up monthly SIP. A **single month** replaces one month.
- Both questions use this same schedule. In "What SIP do I need?" the SIP being
  solved for is the monthly SIP the step-ups apply to; changes and single months
  keep their own amounts.
- Each SIP is split across equity, debt and gold in the same shares as today's
  SIPs (or as the starting amounts when no SIP runs).

## Returns

One annual return (8%, 10% or 12%, or any rate; 10% by default), or a rate per
fund type ("What SIP do I need?" → More options). It is added **every month**:
the monthly rate is the one that compounds to the annual rate
(`(1 + r)^(1/12) − 1`), and each month

`worth = worth × (1 + monthly rate) + this month's SIP`

so a SIP earns from the month after it's paid. (Older saved plans set to
"once a year" open with monthly returns.)

## Can my SIP get me there?

Inputs: the monthly SIP (Kite's, or a what-if amount), target, reach-by month,
the yearly step-up and any Fine-tune changes, and one return from the slider.

- **Readout at the slider's rate**: worth at the end of the reach-by month, the
  gap to the target, and the first month the worth reaches the target (up to
  50 years ahead).
- **Return needed** (`requiredReturn`): the smallest annual return, to 0.1%,
  at which the SIP reaches the target by the end of the reach-by month. Found by
  bisection between 0% and 100% on the same projection. 0 when money put in
  alone gets there; "over 100%" when even that isn't enough. Above 15% it is
  flagged as not realistic.
- **With no returns**: the first month money put in (the 0% end of the slider)
  reaches the target.

Example (tested): ₹21,95,071 put in, ₹80,000 a month, ₹50 L by Dec 2027 needs
about 71.2% a year; at 10% it is about ₹34.2 L by then (₹15.8 L short) and
reaches ₹50 L in 27 months; money put in alone takes 36 months.

## Other answers

- **Road ahead**: the first month the same worth series crosses each mark from
  ₹50 L to ₹10 Cr over 20 years.

## What SIP do I need?

Inputs: target, the month to reach it by and the return; under More options the
step-up, the month the SIP starts, a lump sum added now and rates by fund type.
Today's SIP is shown as context, not typed in: the SIP is the answer.

- The **required SIP** is the smallest first-year monthly SIP, to the rupee,
  whose projection reaches the target by the end of the chosen month. It is
  found by binary search on the same projection, so the reverse answer always
  matches the forward one (tested).
- **Additional SIP** = required − today's SIP (never below zero).
- **Put in by then** = money put in so far + lump sum + every SIP to the date.
- **Returns** = corpus − put in by then.
- **Shortfall or surplus** = what today's SIP reaches by the date − target. With
  a shortfall Miradhana also says when today's SIP would get there, so you can
  choose between paying more and waiting longer.
- A date already past, or a SIP starting after the date, is reported as not
  possible instead of a number.

## Warnings

Fine-tune flags contributions worth a second look: a single month or change
more than 3× the usual SIP or at ₹0, and step-ups above 25% a year.

## Limits

These are projections at a fixed rate, not advice. Real returns vary from year
to year, funds have costs and taxes, and SIP debits can fail. The FI
year in Insights and SWP use the same return setting.
