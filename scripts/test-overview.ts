/* Unit tests for src/lib/overview.ts */
import {
  billsDueSoon,
  monthsOfWeek,
  portfolioChange,
  reviewWeeks,
  sipDebitsToday,
  suggestedAction,
  weeklyReview,
  type SuggestionInputs,
} from "../src/lib/overview";
import { sipCalendar } from "../src/lib/planning";
import type { BudgetTransaction } from "../src/lib/budget";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const today = new Date(2026, 11, 16, 8, 0); // Wednesday 16 Dec 2026, local time
const todayIso = "2026-12-16";

// ---------------------------------------------------------------- portfolio change
const snapshots = [
  { taken_at: "2026-12-14T04:30:00Z", mf_invested: 100000, mf_current: 110000, stocks_invested: 10000, stocks_current: 10000 },
  { taken_at: "2026-12-15T04:30:00Z", mf_invested: 100000, mf_current: 112000, stocks_invested: 10000, stocks_current: 10500 },
  { taken_at: "2026-12-16T04:30:00Z", mf_invested: 105000, mf_current: 118000, stocks_invested: 10000, stocks_current: 10500 },
];
const live = portfolioChange({ invested: 115000, current: 129000, asOf: "2026-12-16T06:00:00Z" }, snapshots, today);
ok(live?.since === "2026-12-15" && live.change === 1500, "today's change: gain now against yesterday's snapshot; a SIP that went in today isn't a change");
const saved = portfolioChange({ invested: 110000, current: 122500, asOf: "2026-12-15T04:30:00Z" }, snapshots, today);
ok(saved?.since === "2026-12-14" && saved.asOf === "2026-12-15" && saved.change === 2500, "saved numbers compare with the snapshot before their own day");
ok(portfolioChange({ invested: 1, current: 2, asOf: "2026-12-14T05:00:00Z" }, snapshots, today) === null, "no earlier snapshot: nothing to compare");
ok(portfolioChange({ invested: 0, current: 0, asOf: null }, snapshots, today) === null, "an empty portfolio: nothing");

// ---------------------------------------------------------------- SIP debits and bills
const calendar = sipCalendar(
  [
    { id: "a", name: "Parag Parikh", sip: 20000 },
    { id: "b", name: "HDFC Mid Cap", sip: 10000 },
    { id: "c", name: "Tata Arbitrage", sip: 5000 },
  ],
  { a: 16, b: 16 },
  { c: 5 },
  today,
);
const debits = sipDebitsToday(calendar, today);
ok(debits.amount === 30000 && debits.names.join(",") === "Parag Parikh,HDFC Mid Cap", "SIPs debiting today from the SIP calendar");

const planned = [
  { id: "rent", name: "Rent", isGroup: false, status: "overdue" as const, planned: 32000, dueDay: 5 },
  { id: "utilities", name: "Utilities", isGroup: true, status: "due" as const, planned: 8000, dueDay: null },
  { id: "electricity", name: "Electricity", isGroup: false, status: "due" as const, planned: 1500, dueDay: 16 },
  { id: "card", name: "Credit card bill", isGroup: false, status: "due" as const, planned: 25000, dueDay: 20 },
  { id: "gym", name: "Gym", isGroup: false, status: "due" as const, planned: 2000, dueDay: 28 },
  { id: "wifi", name: "Wi-Fi", isGroup: false, status: "paid" as const, planned: 1179, dueDay: 10 },
];
const bills = billsDueSoon(planned, today);
ok(bills.map((bill) => bill.id).join(",") === "rent,electricity,card", "bills due: overdue first, then due today and this week; later, paid and groups left out");
ok(bills[1].dueToday && !bills[2].dueToday && bills[0].overdue, "due today and overdue are flagged");

// ---------------------------------------------------------------- one suggested action
const base: SuggestionInputs = {
  kiteExpired: false,
  missedSips: [],
  bills: [],
  sipDebits: { amount: 0, names: [] },
};
ok(suggestedAction(base).id === "all-clear", "nothing to do: all clear");
ok(suggestedAction({ ...base, sipDebits: debits }).text.includes("₹30,000"), "SIPs debiting today: keep the money in the bank");
ok(suggestedAction({ ...base, sipDebits: debits, bills: bills.slice(1) }).id === "bill", "a bill due today comes before SIP debits");
ok(suggestedAction({ ...base, bills: bills.slice(2) }).id === "all-clear", "a bill due later in the week isn't today's action");
ok(suggestedAction({ ...base, bills, missedSips: [{ fund: "BANDHAN SMALL CAP FUND - DIRECT PLAN", gap: 41 }] }).text === "Check Bandhan Small Cap Fund's SIP: no instalment in 41 days.", "a missed SIP comes before bills");
ok(suggestedAction({ ...base, kiteExpired: true, bills, missedSips: [{ fund: "x", gap: 41 }] }).id === "kite-login", "Kite needing a login comes first");

// ---------------------------------------------------------------- weekly review
const weeks = reviewWeeks(todayIso, 3);
ok(weeks.map((week) => `${week.start}..${week.end}`).join(" ") === "2026-12-14..2026-12-20 2026-12-07..2026-12-13 2026-11-30..2026-12-06", "weeks run Monday to Sunday, newest first");
ok(weeks[0].through === todayIso && weeks[0].label === "This week so far" && weeks[1].label === "Last week" && weeks[1].through === "2026-12-13", "this week runs to today; earlier weeks to Sunday");
ok(monthsOfWeek(weeks[2]).join(",") === "2026-11,2026-12" && monthsOfWeek(weeks[0]).join(",") === "2026-12", "a week across two months needs both budgets");

const line = (key: string, date: string, amount: number, category: BudgetTransaction["category"], direction: BudgetTransaction["direction"] = "out", account: BudgetTransaction["account"] = "bank"): BudgetTransaction => ({
  key,
  account,
  date,
  description: key,
  merchant: key,
  amount,
  direction,
  category,
  itemId: null,
  balance: null,
  sequence: 0,
});
const lastWeek = weeks[1];
const review = weeklyReview(lastWeek, {
  moves: [
    { at: "2026-12-07T05:00:00Z", kind: "mf", instrument_id: "a", type: "invest", amount: 20000 },
    { at: "2026-12-13T18:00:00Z", kind: "mf", instrument_id: "b", type: "invest", amount: 10000 }, // 13 Dec 23:30 in India
    { at: "2026-12-13T19:00:00Z", kind: "mf", instrument_id: "b", type: "invest", amount: 999 }, // 14 Dec 00:30 in India: next week
    { at: "2026-12-10T05:00:00Z", kind: "stock", instrument_id: "ITC", type: "withdraw", amount: -4000 },
    { at: "2026-12-01T05:00:00Z", kind: "mf", instrument_id: "a", type: "invest", amount: 5000 },
  ],
  sipEvents: [
    { at: "2026-12-09T05:00:00Z", fund_id: "a", fund: "PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN", event: "amount_changed", old_amount: 20000, new_amount: 25000 },
    { at: "2026-11-09T05:00:00Z", fund_id: "b", fund: "x", event: "paused", old_amount: null, new_amount: null },
  ],
  budget: {
    transactions: [line("rent", "2026-12-09", 32000, "Rent"), line("sip", "2026-12-08", 35000, "Investments"), line("salary", "2026-12-07", 200000, "Income", "in"), line("swiggy", "2026-12-11", 3900, "Food", "out", "card"), line("old", "2026-12-02", 999, "Food")],
    planned: [
      { isGroup: false, paidOn: "2026-12-09", actual: 32000 },
      { isGroup: false, paidOn: "2026-12-01", actual: 6000 },
      { isGroup: true, paidOn: null, actual: 9000 },
    ],
  },
});
ok(review.money?.putIn === 30000 && review.money.takenOut === 4000 && review.money.buys === 2, "money put in and taken out in the week, by the day in India");
ok(review.sipChanges?.length === 1 && review.sipChanges[0].fund === "Parag Parikh Flexi Cap Fund" && review.sipChanges[0].text === "₹20,000 → ₹25,000", "SIP changes in the week");
ok(review.budget?.spent === 35900 && review.budget.fixedPaid === 32000 && review.budget.saved === 35000 && review.budget.lines === 4, "budget: spent (salary and SIPs left out), fixed bills paid that week, SIPs as saved");
const emptyReview = weeklyReview(weeks[0], { moves: null, sipEvents: null, budget: null });
ok(emptyReview.money === null && emptyReview.budget === null && emptyReview.sipChanges === null, "sources not loaded are left out");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
