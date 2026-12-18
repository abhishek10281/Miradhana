/* Unit tests for src/lib/alerts.ts */
import {
  DEFAULT_ALERT_RULES,
  activeAlerts,
  billOverdueAlerts,
  driftAlert,
  fundDownAlerts,
  missedSipAlerts,
  normalizeAlertRules,
  normalizeDismissals,
  visibleAlerts,
  withDismissal,
  type AlertInputs,
} from "../src/lib/alerts";
import { drift } from "../src/lib/insights";
import type { Fund } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const today = new Date("2026-12-16T09:00:00+05:30");
const fund = (id: string, category: Fund["category"], invested: number, current: number, sip = 0): Fund => ({
  id,
  name: `Fund ${id}`,
  folio: "1",
  category,
  units: 1,
  avgNav: 1,
  lastNav: 1,
  invested,
  current,
  sip,
  sipEstimated: false,
});

// ---------------------------------------------------------------- rules
ok(JSON.stringify(normalizeAlertRules(undefined)) === JSON.stringify(DEFAULT_ALERT_RULES), "no saved rules: the defaults");
const cleaned = normalizeAlertRules({ fundDown: { on: false, percent: 500 }, drift: { band: -3 }, missedSip: { on: "yes" } });
ok(cleaned.fundDown.on === false && cleaned.fundDown.percent === 90 && cleaned.drift.on === true && cleaned.drift.band === 1 && cleaned.missedSip.on === true && cleaned.billOverdue.on === true, "saved rules are clamped to the limits and bad values fall back");

// ---------------------------------------------------------------- fund down
const funds = [fund("a", "Equity", 100000, 85000), fund("b", "Equity", 100000, 91000), fund("c", "Debt", 0, 0), fund("d", "Equity", 50000, 30000)];
const down = fundDownAlerts(funds, 10, today);
ok(down.length === 2 && down[0].id === "fund-down:d:2026-12" && down[1].id === "fund-down:a:2026-12", "funds more than 10% below money put in, worst first; 9% down and empty funds left out");
ok(down[1].title.includes("15.0% below what you put in") && down[1].detail.includes("₹85,000") && down[1].detail.includes("₹1,00,000"), "the alert says the base: money put in");
ok(fundDownAlerts(funds, 50, today).length === 0, "a higher threshold raises nothing");
ok(fundDownAlerts(funds, 10, new Date("2027-01-02T09:00:00+05:30"))[0].id.endsWith(":2027-01"), "a new month is a new alert, so a dismissal lasts the month");

// ---------------------------------------------------------------- drift
const target = { Equity: 70, Debt: 20, Gold: 10 };
const skewed = [fund("e", "Equity", 80000, 90000, 20000), fund("f", "Debt", 10000, 10000, 5000)];
ok(drift(skewed, target, 25000).needsAttention && !drift(skewed, target, 25000, 25).needsAttention, "drift uses the band it is given (default 5)");
const driftResult = driftAlert(skewed, target, 5, today);
ok(driftResult?.id === "drift:2026-12" && driftResult.title === "Equity is 20 points above your target", "drift past the band: which type and by how much");
ok(Boolean(driftResult?.detail.includes("Send this month's SIPs")), "drift alert says where to send this month's SIPs");
ok(driftAlert(skewed, target, 25, today) === null, "within a wider band: no alert");
ok(driftAlert(skewed, null, 5, today) === null, "no target split: no alert");
ok(driftAlert([], target, 5, today) === null, "no funds: no alert");

// ---------------------------------------------------------------- missed SIPs
const sips = [
  { fund_id: "a", fund: "Fund a", amount: 5000, status: "active" },
  { fund_id: "b", fund: "Fund b", amount: 3000, status: "active" },
  { fund_id: "c", fund: "Fund c", amount: 2000, status: "paused" },
];
const moves = [
  { at: "2026-11-05T10:00:00Z", kind: "mf", instrument_id: "a", type: "invest", amount: 5000 },
  { at: "2026-12-05T10:00:00Z", kind: "mf", instrument_id: "b", type: "invest", amount: 3000 },
];
const missed = missedSipAlerts(sips, moves, "2026-08-01T00:00:00Z", today);
ok(missed.length === 1 && missed[0].id === "missed-sip:a:2026-11-05" && missed[0].title.includes("40 days"), "a running SIP with no instalment for over 35 days; paused SIPs left out");
ok(missedSipAlerts(sips, moves, "2026-12-01T00:00:00Z", today).length === 0, "nothing until tracking is old enough to tell");

// ---------------------------------------------------------------- bills
const planned = [
  { id: "rent", name: "Rent", isGroup: false, status: "overdue" as const, planned: 32000, dueDay: 5 },
  { id: "utilities", name: "Utilities", isGroup: true, status: "overdue" as const, planned: 8000, dueDay: null },
  { id: "wifi", name: "Wi-Fi", isGroup: false, status: "paid" as const, planned: 1179, dueDay: 10 },
  { id: "card", name: "Credit card bill", isGroup: false, status: "due" as const, planned: 25000, dueDay: 20 },
];
const bills = billOverdueAlerts(planned, "2026-12");
ok(bills.length === 1 && bills[0].id === "bill-overdue:rent:2026-12" && bills[0].detail.includes("due on the 5th"), "only overdue bills (not groups, paid or still due)");

// ---------------------------------------------------------------- everything together
const inputs: AlertInputs = { funds: [...funds, ...skewed], targetSplit: target, history: { sips, moves, trackingSince: "2026-08-01T00:00:00Z" }, budget: { month: "2026-12", planned } };
const all = activeAlerts(inputs, DEFAULT_ALERT_RULES, today);
ok(all.map((alert) => alert.kind).join(",") === "missed-sip,bill-overdue,fund-down,fund-down,drift", "every rule, most pressing kinds first");
const someOff = activeAlerts(inputs, { ...DEFAULT_ALERT_RULES, fundDown: { on: false, percent: 10 }, billOverdue: { on: false } }, today);
ok(!someOff.some((alert) => alert.kind === "fund-down" || alert.kind === "bill-overdue"), "rules switched off raise nothing");
ok(activeAlerts({ ...inputs, history: null, budget: null }, DEFAULT_ALERT_RULES, today).every((alert) => alert.kind === "fund-down" || alert.kind === "drift"), "sources not loaded yet are skipped");

// ---------------------------------------------------------------- dismiss and snooze
let dismissals = withDismissal({}, "drift:2026-12", null, today);
dismissals = withDismissal(dismissals, "bill-overdue:rent:2026-12", 1, today);
ok(visibleAlerts(all, dismissals, today).length === all.length - 2, "dismissed and snoozed alerts are hidden");
const tomorrow = new Date(today.getTime() + 864e5 + 1000);
ok(visibleAlerts(all, dismissals, tomorrow).some((alert) => alert.id === "bill-overdue:rent:2026-12") && !visibleAlerts(all, dismissals, tomorrow).some((alert) => alert.id === "drift:2026-12"), "a snooze ends; a dismissal stays");
const later = withDismissal(dismissals, "x", null, new Date(today.getTime() + 121 * 864e5));
ok(Object.keys(later).join(",") === "x", "dismissals older than 120 days are dropped when a new one is saved");
ok(Object.keys(normalizeDismissals({ good: { at: "2026-12-01", until: null }, bad: { at: 3 }, worse: "no" })).join(",") === "good", "saved dismissals are checked");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
