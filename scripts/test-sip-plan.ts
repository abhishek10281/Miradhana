/* Unit tests for src/lib/sipPlan.ts */
import { contributionWarnings, normalizeSavedPlans, DEFAULT_SIP_PLAN, durationLabel, fundStepUp, firstCrossings, growWithReturns, normalizeSipPlan, planSips, planYears, runPlan, sipFor, steppedBase, whenWorthReaches, type SipPlan } from "../src/lib/sipPlan";
import { effectiveReturns } from "../src/lib/sim";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number, expected: number, tolerance = 1) => Math.abs(actual - expected) <= tolerance;
const today = new Date(2026, 11, 15); // 15 Dec 2026
const plan = (changes: Partial<SipPlan>): SipPlan => ({ ...DEFAULT_SIP_PLAN, ...changes });

// ---------------------------------------------------------------- saved plans
const oldSaved = { startInvested: 100, currentSip: 200000, then: "last", horizonMonths: 36, target: 5000000, phases: [{ id: "a", amount: 150000, months: 12 }], overrides: { 3: 70000 }, stepUps: { A: 10 } };
const migrated = normalizeSipPlan(oldSaved);
ok(!("currentSip" in migrated) && !("startInvested" in migrated) && !("then" in migrated) && !("horizonMonths" in migrated), "normalizeSipPlan: drops the saved SIP and money put in that overrode Kite, the after-that rule and the chart length");
ok(migrated.target === 5000000 && migrated.phases.length === 1 && migrated.overrides[3] === 70000 && migrated.stepUps.A === 10 && migrated.stepUp === 0, "normalizeSipPlan: keeps target, changes, single months and per-fund step-ups");
ok(normalizeSipPlan(null).target === DEFAULT_SIP_PLAN.target && normalizeSipPlan({ stepUp: 99 }).stepUp === 50, "normalizeSipPlan: defaults and a 50% cap");

// ---------------------------------------------------------------- monthly SIP for a month
const withChange = plan({ phases: [{ id: "a", amount: 150000, months: 12 }] });
ok(sipFor(withChange, 80000, 1).amount === 150000 && sipFor(withChange, 80000, 12).amount === 150000 && sipFor(withChange, 80000, 13).amount === 80000, "sipFor: a change, then back to the monthly SIP");
ok(sipFor(plan({ overrides: { 2: 70000 } }), 80000, 2).overridden && sipFor(plan({ overrides: { 2: 70000 } }), 80000, 2).amount === 70000, "sipFor: single-month amount");

// ---------------------------------------------------------------- step-ups
const fundSips = [
  { id: "A", sip: 30000 },
  { id: "B", sip: 10000 },
];
ok(steppedBase(40000, fundSips, { stepUp: 10, stepUps: {} }, 12) === 40000, "steppedBase: first 12 months unchanged");
ok(steppedBase(40000, fundSips, { stepUp: 10, stepUps: {} }, 13) === 44000, "steppedBase: month 13, every SIP up 10%");
ok(steppedBase(40000, fundSips, { stepUp: 0, stepUps: { A: 10 } }, 13) === 43000, "steppedBase: a fund's own step-up (A 10%, B 0%) → 33,000 + 10,000");
ok(steppedBase(40000, fundSips, { stepUp: 10, stepUps: { B: 5 } }, 25) === 36300 + 11025, "steppedBase: month 25, A at the 10% for all, B its own 5%");
ok(steppedBase(40000, [], { stepUp: 10, stepUps: {} }, 25) === 48400, "steppedBase: no per-fund SIPs, the whole SIP steps up");
ok(fundStepUp({ stepUp: 8, stepUps: { A: 0 } }, "A") === 0 && fundStepUp({ stepUp: 8, stepUps: {} }, "A") === 8, "fundStepUp: own value (even 0) wins over the one for all");

// ---------------------------------------------------------------- when will I have put in the target
const flat = runPlan(plan({ target: 5000000 }), { invested: 1200000, monthlySip: 80000 }, today);
ok(flat.targetMonth === Math.ceil(3800000 / 80000), `runPlan: 50L from 12L at 80k/mo takes ${flat.targetMonth} months (48)`);
ok(flat.targetDate?.getFullYear() === 2030 && flat.targetDate?.getMonth() === 11, "runPlan: target month Dec 2030");
ok(flat.investedByTarget === 1200000 + 48 * 80000 && flat.averageToTarget === 80000, "runPlan: put in by the end and average a month");
ok(flat.months.length === 54 && flat.months[0].date.getMonth() === 0 && flat.months[0].date.getFullYear() === 2027, "runPlan: shows through the target and a little past (51 → 54 months), from Jan 2027");
const stepped = runPlan(plan({ target: 5000000, stepUp: 10 }), { invested: 1200000, monthlySip: 80000 }, today);
ok(stepped.targetMonth != null && stepped.targetMonth < 48 && near(stepped.averageToTarget ?? 0, ((stepped.investedByTarget ?? 0) - 1200000) / (stepped.targetMonth ?? 1), 0.01), `runPlan: a 10% step-up gets there sooner (month ${stepped.targetMonth})`);
const changed = runPlan(plan({ target: 5000000, phases: [{ id: "a", amount: 160000, months: 600 }] }), { invested: 1200000, monthlySip: 80000 }, today);
ok(changed.targetMonth === 24, "runPlan: ₹1.6 L a month gets there in 24 months");
const overridden = runPlan(plan({ target: 0, overrides: { 1: 70000, 2: 150000 } }), { invested: 0, monthlySip: 80000 }, today);
ok(overridden.months.slice(0, 3).map((month) => month.sip).join(",") === "70000,150000,80000" && overridden.months.length === 36, "runPlan: single months; no target shows 36 months");
ok(runPlan(plan({ target: 100 }), { invested: 500, monthlySip: 0 }, today).targetMonth === 0, "runPlan: already past the target");
const unreachable = runPlan(plan({ target: 1e9 }), { invested: 0, monthlySip: 0 }, today);
ok(unreachable.targetMonth === null && unreachable.averageToTarget === null && unreachable.months.length === 36, "runPlan: unreachable target");

// ---------------------------------------------------------------- with returns
const zero = { Equity: 0, Debt: 0, Gold: 0 };
const noReturn = growWithReturns([{ sip: 1000 }, { sip: 1000 }], { Equity: 5000, Debt: 0, Gold: 0 }, { Equity: 1000, Debt: 0, Gold: 0 }, zero);
ok(noReturn[1] === 7000, "growWithReturns: at 0% it equals money put in");
const twelve = growWithReturns(Array.from({ length: 12 }, () => ({ sip: 0 })), { Equity: 100000, Debt: 0, Gold: 0 }, { Equity: 0, Debt: 0, Gold: 0 }, { Equity: 12, Debt: 0, Gold: 0 });
ok(near(twelve[11], 112000), "growWithReturns: 12% a year on what's put in");
const split = growWithReturns([{ sip: 1000 }], { Equity: 0, Debt: 0, Gold: 0 }, { Equity: 750, Debt: 250, Gold: 0 }, { Equity: 0, Debt: 100, Gold: 0 });
ok(near(split[0], 1000), "growWithReturns: SIP split by today's shares, added at the month's end");
const yearly = growWithReturns(Array.from({ length: 24 }, () => ({ sip: 1000 })), { Equity: 100000, Debt: 0, Gold: 0 }, { Equity: 1000, Debt: 0, Gold: 0 }, { Equity: 10, Debt: 0, Gold: 0 });
ok(near(yearly[10], 111000) && near(yearly[11], 122000), "growWithReturns: no returns mid-year; at year end 10% on the start-of-year 1L, SIPs added as paid (1.1L + 12k)");
ok(near(yearly[23], 122000 * 1.1 + 12000), "growWithReturns: year 2 credits 10% on what was there at its start");
const years = planYears(Array.from({ length: 18 }, (_, index) => ({ date: new Date(2027, index, 1), sip: 1000, invested: 100000 + (index + 1) * 1000 })), growWithReturns(Array.from({ length: 18 }, () => ({ sip: 1000 })), { Equity: 100000, Debt: 0, Gold: 0 }, { Equity: 1000, Debt: 0, Gold: 0 }, { Equity: 10, Debt: 0, Gold: 0 }), 100000);
ok(years.length === 2 && years[0].sipsThisYear === 12000 && near(years[0].returnsThisYear, 10000) && near(years[0].worthAtEnd, 122000) && years[1].sipsThisYear === 6000 && near(years[1].returnsThisYear, 0), "planYears: SIPs, returns and worth per plan year; part-year at the end");

// ---------------------------------------------------------------- when the money is worth the target
const allEquity = (amount: number) => ({ Equity: amount, Debt: 0, Gold: 0 });
const tenPercent = effectiveReturns({ returns: { Equity: 12, Debt: 7, Gold: 9 }, singleReturn: 10 });
ok(tenPercent.Equity === 10 && tenPercent.Debt === 10 && tenPercent.Gold === 10, "effectiveReturns: one rate for every fund type");
ok(effectiveReturns({ returns: { Equity: 12, Debt: 7, Gold: 9 }, singleReturn: null }).Debt === 7, "effectiveReturns: rates by type when the one rate is off");
const withReturns = whenWorthReaches(plan({ target: 5000000 }), { invested: 1200000, monthlySip: 80000 }, allEquity(1200000), allEquity(80000), tenPercent, today);
ok(withReturns.targetMonth != null && withReturns.targetMonth < 48, `whenWorthReaches: at 10% the worth reaches 50L before money put in does (month ${withReturns.targetMonth} < 48)`);
ok(withReturns.investedByThen === 1200000 + (withReturns.targetMonth ?? 0) * 80000 && (withReturns.worthByThen ?? 0) >= 5000000, "whenWorthReaches: money put in by then and worth by then");
const zeroReturn = whenWorthReaches(plan({ target: 5000000 }), { invested: 1200000, monthlySip: 80000 }, allEquity(1200000), allEquity(80000), { Equity: 0, Debt: 0, Gold: 0 }, today);
ok(zeroReturn.targetMonth === 48, "whenWorthReaches: at 0% it matches money put in (48 months)");
const noSip = whenWorthReaches(plan({ target: 2400000 }), { invested: 1200000, monthlySip: 0 }, allEquity(1200000), allEquity(0), tenPercent, today);
ok(noSip.targetMonth === 88, `whenWorthReaches: 12L doubles at 10% a year added monthly in month 88 (1.1^(88/12) = 2.01; month ${noSip.targetMonth})`);
ok(whenWorthReaches(plan({ target: 100 }), { invested: 500, monthlySip: 0 }, allEquity(500), allEquity(0), tenPercent, today).targetMonth === 0, "whenWorthReaches: already there");
ok(whenWorthReaches(plan({ target: 1e9 }), { invested: 0, monthlySip: 0 }, allEquity(0), allEquity(0), tenPercent, today).targetMonth === null, "whenWorthReaches: nothing put in, never");
const roadPlan = plan({ target: 5000000, stepUp: 10 });
const roadStart = { invested: 1155000, monthlySip: 40000 };
const roadWorth = growWithReturns(planSips(roadPlan, roadStart, 240), allEquity(1155000), allEquity(40000), tenPercent, "monthly");
ok(firstCrossings(roadWorth, [5000000])[5000000] === whenWorthReaches(roadPlan, roadStart, allEquity(1155000), allEquity(40000), tenPercent, today).targetMonth, "road ahead and the answer agree on the month ₹50 L is reached");
ok(planSips(roadPlan, roadStart, 13)[12].sip === 44000 && planSips(roadPlan, roadStart, 0).length === 0, "planSips: step-up from month 13; zero months gives none");
ok(JSON.stringify(firstCrossings([10, 20, 30], [15, 25, 99])) === JSON.stringify({ 15: 2, 25: 3 }), "firstCrossings: first month each mark is reached; marks never reached are left out");
// ---------------------------------------------------------------- unusual contributions and saved plans
const warned = contributionWarnings(plan({ overrides: { 2: 300000, 3: 0 }, phases: [{ id: "a", amount: 200000, months: 6 }], stepUp: 30, stepUps: { A: 40 } }), 40000, today);
ok(warned.length === 5 && warned[0].startsWith("Feb 2027: ₹3,00,000 is 7.5×") && warned[1] === "Mar 2027: no SIP that month." && warned[2].startsWith("Change 1 (from Jan 2027): ₹2,00,000 a month is 5.0×"), "contributionWarnings: big and skipped months, a big change, steep step-ups");
ok(contributionWarnings(plan({ overrides: { 2: 60000 }, stepUp: 10 }), 40000, today).length === 0, "contributionWarnings: ordinary changes pass");
const savedList = normalizeSavedPlans([{ id: "p1", name: "Aggressive", savedAt: "2026-12-16T10:00:00Z", plan: { target: 1e7, currentSip: 200000 }, monthlySip: 60000, singleReturn: 12, returns: {} }, { name: "no id" }, "junk"]);
ok(savedList.length === 1 && savedList[0].plan.target === 1e7 && !("currentSip" in savedList[0].plan) && savedList[0].returns.Equity === 12 && savedList[0].singleReturn === 12, "normalizeSavedPlans: keeps well-formed plans, normalises them, drops junk");
ok([normalizeSipPlan({ compounding: "yearly", startFrom: "value" }), normalizeSipPlan({}), DEFAULT_SIP_PLAN].every((saved) => saved.compounding === "monthly" && saved.startFrom === "invested"), "normalizeSipPlan: always from money put in with returns added monthly, whatever an older plan saved");
const monthlyGrowth = growWithReturns(Array.from({ length: 12 }, () => ({ sip: 0 })), allEquity(100000), allEquity(0), tenPercent, "monthly");
ok(near(monthlyGrowth[11], 110000) && monthlyGrowth[5] > 100000, "growWithReturns monthly: 10% a year compounded monthly, growing mid-year too");
ok(durationLabel(32) === "2 yrs 8 mos" && durationLabel(12) === "1 yr" && durationLabel(1) === "1 mo" && durationLabel(0) === "already there", "durationLabel");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
