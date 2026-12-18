/* Unit tests for src/lib/insights.ts. Run: npx tsx scripts/test-insights.ts */
import { xirr, trackedReturn, portfolioTrackedReturn, drift, fireYear, taxView, fyOf, isElss, sipChecks, netWorth, monthOf, categorise, compareScenarios, TAX } from "../src/lib/insights";
import type { Fund, SimParams } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number | null, expected: number, tolerance = 1e-4) => actual != null && Math.abs(actual - expected) < tolerance;

// XIRR
ok(near(xirr([{ at: "2025-01-01", amount: -1000 }, { at: "2026-01-01", amount: 1100 }]), 0.1), "xirr: 10% over one year");
ok(near(xirr([{ at: "2008-01-01", amount: -10000 }, { at: "2008-03-01", amount: 2750 }, { at: "2008-10-30", amount: 4250 }, { at: "2009-02-15", amount: 3250 }, { at: "2009-04-01", amount: 2750 }]), 0.373362535, 1e-6), "xirr: Excel reference example (37.34%)");
ok(xirr([{ at: "2025-01-01", amount: -1000 }]) === null, "xirr: single flow -> null");
ok(xirr([{ at: "2025-01-01", amount: -1000 }, { at: "2025-06-01", amount: -10 }]) === null, "xirr: all outflows -> null");
ok(near(xirr([{ at: "2025-01-01", amount: -1000 }, { at: "2026-01-01", amount: 500 }]), -0.5), "xirr: losses (-50%)");

// tracked returns
const today = new Date("2026-12-15T00:00:00Z");
const trackedFund = { kind: "mf" as const, id: "F1", name: "Fund", startAt: "2026-06-01", startValue: 100000, moves: [{ at: "2026-07-01", amount: 10000 }, { at: "2026-09-01", amount: -5000 }] };
const returns = trackedReturn(trackedFund, 120000, today);
ok(returns.gain === 15000 && returns.putIn === 10000 && returns.takenOut === 5000, "trackedReturn: gain = now - start - in + out");
ok(returns.days === 197 && returns.xirr != null && returns.xirr > 0.2 && returns.xirr < 0.4, `trackedReturn: annualised after 90 days (${(returns.xirr! * 100).toFixed(1)}%)`);
ok(trackedReturn({ ...trackedFund, startAt: "2026-12-01" }, 120000, today).xirr === null, "trackedReturn: no xirr before 90 days");
const portfolioReturn = portfolioTrackedReturn([trackedFund, { ...trackedFund, kind: "stock", id: "S1", moves: [] }], { "mf:F1": 120000, "stock:S1": 90000 }, today);
ok(portfolioReturn != null && portfolioReturn.gain === 15000 - 10000 && portfolioReturn.startValue === 200000, "portfolio return adds holdings");

// drift
const fund = (category: "Equity" | "Debt" | "Gold", current: number): Fund => ({ id: category, name: category, folio: "", category, units: 1, avgNav: 1, lastNav: 1, invested: current, current, sip: 0, sipEstimated: false });
const driftResult = drift([fund("Equity", 80000), fund("Debt", 20000)], { Equity: 70, Debt: 20, Gold: 10 }, 10000);
ok(Math.round(driftResult.rows[0].share) === 80 && Math.round(driftResult.rows[0].drift) === 10 && driftResult.needsAttention, "drift: equity 80% vs 70% target flagged");
ok(driftResult.direct.find((direction) => direction.cat === "Equity")!.amount === 0 && driftResult.direct.reduce((total, direction) => total + direction.amount, 0) === 10000, "drift: new money goes to underweight debt/gold only");
ok(Math.round(driftResult.topUp) === Math.round(80000 / 0.7 - 100000), "drift: top-up to reach target without selling");
const onTarget = drift([fund("Equity", 70000), fund("Debt", 20000), fund("Gold", 10000)], { Equity: 70, Debt: 20, Gold: 10 }, 10000);
ok(!onTarget.needsAttention && onTarget.direct.find((direction) => direction.cat === "Equity")!.amount === 7000, "drift: on target -> split by target");

// FIRE
const simParams: SimParams = { years: 20, extraEquity: 0, stepUp: 0, returns: { Equity: 12, Debt: 7, Gold: 9 }, singleReturn: null, inflation: 6 };
const fire = fireYear([{ ...fund("Equity", 2000000), sip: 80000 }], simParams, { monthlyExpense: 50000, withdrawalRate: 4 });
ok(fire.fiToday === 15000000, "fire: FI number = 12 x expenses / 4%");
ok(fire.year != null && fire.year > 5 && fire.year < 30, `fire: reaches FI in year ${fire.year}`);
ok(Math.abs(fire.points[0].corpus - 2000000) < 1, "fire: starts from invested amount");
const never = fireYear([fund("Equity", 1000)], simParams, { monthlyExpense: 500000, withdrawalRate: 3 }, 0, 10);
ok(never.year === null, "fire: null when not reached");

// tax
ok(fyOf(new Date("2026-12-15")) === "2026-27" && fyOf(new Date("2027-02-01")) === "2026-27" && fyOf(new Date("2027-04-01")) === "2027-28", "fyOf: April-March year");
ok(isElss("MIRAE ASSET ELSS TAX SAVER FUND - DIRECT PLAN") && isElss("Parag Parikh Tax Saver") && !isElss("HDFC MID CAP FUND"), "isElss");
const tax = taxView([{ ...fund("Equity", 0), name: "X ELSS", invested: 100000, current: 160000 }, { ...fund("Debt", 0), invested: 1, current: 5 }], [{ invested: 10000, current: 12000 }], 50000);
ok(tax.unrealised === 62000 && tax.room === 75000 && tax.elss.length === 1 && TAX.ltcgExemption === 125000, "taxView: unrealised equity gains and harvest room");

// SIP checks
const sips = [{ fund_id: "A", fund: "Fund A", amount: 5000, status: "active" }, { fund_id: "B", fund: "Fund B", amount: 3000, status: "active" }, { fund_id: "C", fund: "Fund C", amount: 0, status: "paused" }];
const moves = [{ at: "2026-12-05", kind: "mf", instrument_id: "A", type: "invest", amount: 5000 }, { at: "2026-10-01", kind: "mf", instrument_id: "B", type: "invest", amount: 3000 }];
const checks = sipChecks(sips, moves, "2026-09-01", today);
ok(checks.ready && checks.missing.length === 1 && checks.missing[0].fund_id === "B" && checks.active === 2, "sipChecks: flags SIP with no instalment in 35+ days");
ok(!sipChecks(sips, moves, "2026-12-01", today).ready, "sipChecks: waits until tracking is 35+ days old");

// net worth
const worth = netWorth(1000000, [{ id: "1", kind: "EPF", label: "EPF", value: 500000, updated: "" }, { id: "2", kind: "Loan", label: "Car", value: 200000, updated: "" }]);
ok(worth.total === 1300000 && worth.owed === 200000, "netWorth: portfolio + assets - loans");

// spending
ok(monthOf("05/12/2026") === "2026-12" && monthOf("2026-11-30") === "2026-11" && monthOf("05 Dec 2026") === "2026-12" && monthOf("Dec 5, 2026") === "2026-12" && monthOf("5-12-26") === "2026-12", "monthOf: common Indian formats");
ok(categorise("SWIGGY*ORDER 1234") === "Food" && categorise("UBER INDIA") === "Travel" && categorise("Random shop") === "Other", "categorise");

// scenarios
const comparison = compareScenarios([{ ...fund("Equity", 100000), sip: 10000 }], [{ id: "a", name: "A", sim: simParams, extra: 0, saved: "" }, { id: "b", name: "B", sim: simParams, extra: 10000, saved: "" }]);
ok(comparison[1].end > comparison[0].end && comparison[0].values.length === 3, "compareScenarios: more SIP -> bigger corpus");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
