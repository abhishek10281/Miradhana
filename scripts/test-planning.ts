/* Unit tests for src/lib/planning.ts and the per-fund step-up in src/lib/sim.ts */
import { buildLots, debitDate, inferredDebitDays, sellCheck, sipCalendar, type PlanningOrder } from "../src/lib/planning";
import { simulate } from "../src/lib/sim";
import { DEFAULT_SIM } from "../src/lib/simDefaults";
import type { Fund } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number, expected: number, tolerance = 0.01) => Math.abs(actual - expected) <= tolerance;
const today = new Date(2026, 11, 15); // 15 Dec 2026

const order = (fields: Partial<PlanningOrder>): PlanningOrder => ({ fund_id: "F1", fund: "Fund one", transaction_type: "BUY", is_sip: null, status: "COMPLETE", units: 10, amount: 1000, traded_on: "2026-01-05", ...fields });
const fund = (fields: Partial<Fund>): Fund => ({ id: "F1", name: "Fund one", folio: "1", category: "Equity", units: 100, avgNav: 10, lastNav: 12, invested: 1000, current: 1200, sip: 0, sipEstimated: false, ...fields });

// ---------------------------------------------------------------- SIP calendar
const guessed = inferredDebitDays([
  order({ fund_id: "F1", traded_on: "2025-03-07", is_sip: true }),
  order({ fund_id: "F1", traded_on: "2025-02-20", is_sip: null }), // earlier one-off buy, not a SIP
  order({ fund_id: "F2", traded_on: "2025-06-12" }),
  order({ fund_id: "F2", traded_on: "2025-05-28", status: "REJECTED" }),
  order({ fund_id: "F3", traded_on: "2025-06-01", transaction_type: "SELL" }),
]);
ok(guessed.F1 === 7, "inferredDebitDays: first SIP order wins over an earlier one-off buy");
ok(guessed.F2 === 12, "inferredDebitDays: first completed buy when no SIP flag (rejected order ignored)");
ok(guessed.F3 === undefined, "inferredDebitDays: sells don't count");
const usualDays = inferredDebitDays([
  order({ fund_id: "U1", is_sip: true, traded_on: "2026-01-05" }),
  order({ fund_id: "U1", is_sip: true, traded_on: "2026-02-05" }),
  order({ fund_id: "U1", is_sip: true, traded_on: "2026-04-07" }), // 5 Apr was a Sunday
  order({ fund_id: "U1", is_sip: true, traded_on: "2026-03-05" }),
  order({ fund_id: "U2", is_sip: true, traded_on: "2026-02-03" }),
  order({ fund_id: "U2", is_sip: true, traded_on: "2026-01-02" }),
]);
ok(usualDays.U1 === 5, "inferredDebitDays: the usual day (5th) wins over a holiday-shifted first or odd instalment");
ok(usualDays.U2 === 2, "inferredDebitDays: a tie goes to the day seen first (2 Jan before 3 Feb)");
ok(debitDate(31, 2027, 1).getDate() === 28 && debitDate(30, 2028, 1).getDate() === 29, "debitDate: day 31 falls on the last day of February");

const calendar = sipCalendar(
  [
    { id: "A", name: "Alpha", sip: 20000 },
    { id: "B", name: "Beta", sip: 10000 },
    { id: "C", name: "Gamma", sip: 5000 },
    { id: "D", name: "Delta", sip: 5000 },
    { id: "E", name: "Stopped", sip: 0 },
  ],
  { A: 5, C: 20 },
  { A: 9, B: 15, C: 3 },
  today,
);
ok(calendar.entries.length === 4, "sipCalendar: SIPs of ₹0 are left out");
ok(calendar.monthTotal === 40000, "sipCalendar: month total 20k + 10k + 5k + 5k = 40k");
ok(calendar.entries[0].id === "B" && calendar.entries[0].next?.getDate() === 15 && calendar.entries[0].next?.getMonth() === 11, "sipCalendar: Beta debits today (15 Dec), first");
ok(calendar.entries[1].id === "C" && calendar.entries[1].source === "set" && calendar.entries[1].day === 20, "sipCalendar: a day the person set wins over the guessed one");
const alpha = calendar.entries.find((entry) => entry.id === "A")!;
ok(alpha.next?.getMonth() === 0 && alpha.next?.getFullYear() === 2027 && alpha.next?.getDate() === 5, "sipCalendar: day 5 has passed, so next is 5 Jan 2027");
ok(calendar.remainingThisMonth === 15000, "sipCalendar: still to go out in December: Beta 10k + Gamma 5k");
ok(calendar.unknownCount === 1 && calendar.unknownTotal === 5000 && calendar.entries.at(-1)?.id === "D", "sipCalendar: unknown day listed last");
ok(calendar.nextDebit?.amount === 10000 && calendar.nextDebit.names.join() === "Beta", "sipCalendar: next debit is Beta's ₹10,000");

// ---------------------------------------------------------------- lots
const lots = buildLots(
  [
    order({ traded_on: "2024-01-10", units: 10, amount: 1000 }),
    order({ traded_on: "2024-06-10", units: 10, amount: 1200 }),
    order({ traded_on: "2024-07-01", transaction_type: "SELL", units: 15, amount: 1800 }),
    order({ traded_on: "2025-01-10", units: 20, amount: 2600 }),
    order({ fund_id: "F2", traded_on: "2025-01-10", units: 5, amount: 500 }),
    order({ fund_id: "F3", traded_on: "2025-01-10", units: 50, amount: 500 }),
  ],
  { F1: 40, F2: 5, F3: 30, F4: 8 },
);
ok(lots.F1.lots.length === 2 && near(lots.F1.lots[0].units, 5) && near(lots.F1.lots[0].cost, 600) && lots.F1.lots[0].date === "2024-06-10", "buildLots: a sale of 15 takes the first lot and half the second (first in, first out)");
ok(near(lots.F1.unknownUnits, 15), "buildLots: 40 held, 25 explained by orders → 15 with unknown dates");
ok(lots.F2.unknownUnits === 0 && lots.F2.lots.length === 1, "buildLots: orders explain every unit");
ok(near(lots.F3.lots[0].units, 30) && near(lots.F3.lots[0].cost, 300), "buildLots: more units in orders than held → oldest trimmed to match");
const sameDay = buildLots(
  [order({ fund_id: "S1", traded_on: "2026-01-05", units: 3, amount: 300 }), order({ fund_id: "S1", traded_on: "2026-01-05", units: 4, amount: 400 }), order({ fund_id: "S1", traded_on: "2026-01-05", transaction_type: "SELL", units: 3, amount: 300 })],
  { S1: 4 },
);
ok(sameDay.S1.lots.length === 1 && sameDay.S1.lots[0].id === "2026-01-05#2" && sameDay.S1.lots[0].units === 4, "buildLots: two buys on one day keep their order (#1, #2); the same-day sale takes the first");
ok(lots.F1.firstOrder === "2024-01-10" && lots.F4.firstOrder === null, "buildLots: earliest saved buy per fund");
ok(lots.F4.lots.length === 0 && lots.F4.unknownUnits === 8, "buildLots: no orders → every unit unknown");

// ---------------------------------------------------------------- sell check: ELSS lock-in
const equityFund0 = () => fund({ id: "Q0", name: "Flexi Cap Fund", units: 60, current: 6000 });
const elssFund = fund({ id: "E1", name: "Mirae Asset ELSS Tax Saver Fund", units: 300, current: 30000 }); // NAV 100
const elssLots = buildLots(
  [
    order({ fund_id: "E1", traded_on: "2023-06-01", units: 100, amount: 5000 }),
    order({ fund_id: "E1", traded_on: "2024-03-01", units: 100, amount: 7000 }),
    order({ fund_id: "E1", traded_on: "2026-11-01", units: 50, amount: 4800 }),
  ],
  { E1: 300 },
);
const elssCheck = sellCheck(elssFund, elssLots.E1, null, today);
ok(elssCheck.elss && elssCheck.nav === 100, "sellCheck: ELSS fund, NAV = 30,000 / 300 = 100");
ok(elssCheck.lockedUnits === 150 && elssCheck.lockedValue === 15000, "sellCheck: lots from Mar 2024 and Nov 2026 still locked (150 units, ₹15,000)");
ok(elssCheck.nextUnlock?.date === "2027-03-01" && elssCheck.nextUnlock.units === 100, "sellCheck: next unlock 1 Mar 2027 for 100 units");
ok(elssCheck.sellableUnits === 150 && elssCheck.sellableValue === 15000, "sellCheck: sellable = Jun 2023 lot (100) + 50 unknown-date units");
ok(elssCheck.unknownUnits === 50 && elssCheck.exitLoadCost === 0, "sellCheck: no exit load without a rule");

ok(elssCheck.maybeLockedUnits === 0, "sellCheck: unknown ELSS units are free when the earliest saved order is over 3 years old");
const recentElss = sellCheck(elssFund, buildLots([order({ fund_id: "E1", traded_on: "2026-12-01", units: 10, amount: 1000 })], { E1: 300 }).E1, null, today);
ok(recentElss.maybeLockedUnits === 290 && recentElss.maybeLockedValue === 29000 && recentElss.maybeLockedUntil === "2029-12-01", "sellCheck: only a recent order saved → 290 unknown ELSS units may be locked until 1 Dec 2029 at the latest");
ok(recentElss.sellableUnits === 0 && recentElss.sellableValue === 0 && recentElss.lockedUnits === 10, "sellCheck: maybe-locked units stay out of what can be sold");
const noOrdersElss = sellCheck(elssFund, undefined, null, today);
ok(noOrdersElss.maybeLockedUnits === 300 && noOrdersElss.maybeLockedUntil === null && noOrdersElss.sellableValue === 0, "sellCheck: ELSS with no saved orders: everything may be locked, no bound known");
ok(sellCheck(equityFund0(), undefined, null, today).sellableUnits === 60, "sellCheck: non-ELSS units with no saved orders are sellable");

// ---------------------------------------------------------------- sell check: exit load and short-term gains
const equityFund = fund({ id: "Q1", name: "Flexi Cap Fund", units: 60, current: 6000 }); // NAV 100
const equityLots = buildLots(
  [
    order({ fund_id: "Q1", traded_on: "2025-06-01", units: 20, amount: 1600 }), // 562 days held: long-term, no load
    order({ fund_id: "Q1", traded_on: "2026-03-01", units: 20, amount: 1800 }), // 289 days: short-term, under a 1-year load
    order({ fund_id: "Q1", traded_on: "2026-12-01", units: 20, amount: 2100 }), // 14 days: short-term, under load, a loss of 100
  ],
  { Q1: 60 },
);
const equityCheck = sellCheck(equityFund, equityLots.Q1, { percent: 1, days: 365 }, today);
ok(equityCheck.exitLoadUnits === 40 && near(equityCheck.exitLoadCost, 40), "sellCheck: 1% load on 40 units × ₹100 = ₹40");
ok(equityCheck.exitLoadFreeFrom === "2027-12-01", "sellCheck: no load on any lot from 1 Dec 2027 (365 days after 1 Dec 2026)");
ok(near(equityCheck.shortTermGain, 200 - 100), "sellCheck: short-term gains = (2,000 − 1,800) + (2,000 − 2,100) = ₹100");
ok(equityCheck.lots[0].longTerm && !equityCheck.lots[0].exitLoadUntil && equityCheck.lots[1].exitLoadUntil === "2027-02-28", "sellCheck: per-lot long-term flag and last exit-load day");
const debtCheck = sellCheck({ ...equityFund, category: "Debt" }, equityLots.Q1, { percent: 0.25, days: 7 }, today);
ok(debtCheck.exitLoadUnits === 0 && debtCheck.shortTermGain === 0, "sellCheck: a 7-day load is over for every lot; no equity short-term gains on debt");

// ---------------------------------------------------------------- simulator per-fund step-up
const simFunds = [fund({ id: "A", invested: 0, sip: 10000 }), fund({ id: "B", category: "Debt", invested: 0, sip: 10000 })];
const flatSim = { ...DEFAULT_SIM, years: 2, stepUp: 0, returns: { Equity: 0, Debt: 0, Gold: 0 } };
ok(simulate(simFunds, flatSim, 0).points[2].invested === 480000, "simulate: no step-ups, 2 years of 20k = 4.8L");
ok(simulate(simFunds, flatSim, 0, { A: 10, B: 10 }).points[2].invested === 240000 + 264000, "simulate: per-fund 10% step-up applies to debt too when set (year 2: 2 × 11k × 12)");
ok(simulate(simFunds, { ...flatSim, stepUp: 10 }, 0).points[2].invested === 240000 + 132000 + 120000, "simulate: the global step-up still skips debt");
ok(simulate(simFunds, { ...flatSim, stepUp: 10 }, 0, { A: -20, B: 0 }).points[2].invested === 480000, "simulate: per-fund rates override the dial; negative rates count as 0");


console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
