/* Unit tests for src/lib/goalSimulator.ts */
import { inrCompact } from "../src/lib/format";
import { chartHorizon, firstMonthReaching, formatRate, goalSips, monthKey, monthsUntilMonth, projectGoal, requiredReturn, requiredSip, simulateGoal, simulateNeed, simulateReach, withSingleReturn, type GoalInputs } from "../src/lib/goalSimulator";
import { DEFAULT_SIP_PLAN, runPlan } from "../src/lib/sipPlan";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number, expected: number, tolerance = 1) => Math.abs(actual - expected) <= tolerance;
const today = new Date(2026, 11, 16);
const base: GoalInputs = {
  target: 5_000_000,
  targetMonth: 60,
  startByCategory: { Equity: 1_155_000, Debt: 0, Gold: 0 },
  investedSoFar: 1_155_000,
  sipShareByCategory: { Equity: 40_000, Debt: 0, Gold: 0 },
  returns: { Equity: 10, Debt: 10, Gold: 10 },
  compounding: "monthly",
  existingSip: 40_000,
  stepUp: 0,
  sipStartMonth: 1,
  lumpSum: 0,
};
const corpus = (inputs: GoalInputs, sip: number) => projectGoal(inputs, sip).at(-1) ?? 0;

// ---------------------------------------------------------------- reverse matches forward
const needed = requiredSip(base);
ok(corpus(base, needed) >= base.target && corpus(base, needed - 1) < base.target, `requiredSip: the smallest SIP to the rupee (₹${needed}) reaches ₹50 L, ₹1 less doesn't`);
const yearly = { ...base, compounding: "yearly" as const };
const neededYearly = requiredSip(yearly);
ok(corpus(yearly, neededYearly) >= base.target && corpus(yearly, neededYearly - 1) < base.target, "requiredSip: the engine still matches forward with returns once a year");
ok(needed < neededYearly, "monthly compounding (what Plan uses) needs a smaller SIP than once a year");

// ---------------------------------------------------------------- inputs move the answer the right way
ok(requiredSip({ ...base, stepUp: 10 }) < needed, "a yearly step-up lowers the first-year SIP needed");
ok(requiredSip({ ...base, lumpSum: 500_000 }) < needed, "a lump sum lowers the SIP needed");
ok(requiredSip({ ...base, sipStartMonth: 13 }) > needed, "starting SIPs a year later raises the SIP needed");
ok(requiredSip({ ...base, targetMonth: 120 }) < needed, "a later date lowers the SIP needed");
ok(requiredSip({ ...base, target: 1_000_000 }) === 0, "already enough with no SIP: ₹0 needed");
ok(requiredSip({ ...base, sipStartMonth: 70 }) === Number.POSITIVE_INFINITY, "SIPs starting after the target date can't get there");

// ---------------------------------------------------------------- the full answer
const result = simulateGoal(base);
ok(result.feasible && result.requiredSip === needed && result.additionalSip === Math.max(0, needed - 40_000), "simulateGoal: required, existing and additional SIP");
ok(result.schedule.length === 60 && near(result.principal, 1_155_000 + needed * 60) && near(result.gains, result.corpus - result.principal), "simulateGoal: schedule, total principal and gains");
ok(near(result.corpusWithExisting, corpus(base, 40_000)) && near(result.surplus, result.corpusWithExisting - 5_000_000), "simulateGoal: corpus with today's SIP and the shortfall or surplus");
ok(result.surplus < 0 ? (result.monthWithExisting ?? 0) > 60 : (result.monthWithExisting ?? 999) <= 60, "simulateGoal: with a shortfall today's SIP gets there after the date (a later date is needed)");
ok(simulateGoal({ ...base, targetMonth: 0 }).feasible === false, "simulateGoal: a date already past is not feasible");
const valueStart = simulateGoal({ ...base, startByCategory: { Equity: 1_317_569, Debt: 0, Gold: 0 } });
ok(valueStart.requiredSip < needed && valueStart.principal === 1_155_000 + valueStart.requiredSip * 60, "a bigger start needs less SIP; principal counts the money put in");

// ---------------------------------------------------------------- helpers
ok(goalSips({ stepUp: 10, sipStartMonth: 3 }, 1000, 15).join(",") === "0,0,1000,1000,1000,1000,1000,1000,1000,1000,1000,1000,1000,1000,1100", "goalSips: nothing before the start month, step-up 12 months after it");
ok(monthsUntilMonth("2027-12", today) === 12 && monthsUntilMonth("2026-12", today) === 0 && monthKey(1, today) === "2027-01", "monthsUntilMonth and monthKey");
ok([5e6, 1.25e7, 4285900, 3e7, 45000].map(inrCompact).join(" | ") === "₹50 L | ₹1.25 Cr | ₹42.86 L | ₹3 Cr | ₹45,000", "inrCompact: lakh and crore without trailing zeros");

// ---------------------------------------------------------------- "Can my SIP get me there?" with today's numbers
// ₹21,95,071 put in, ₹80,000 a month, ₹50 L by Dec 2027, returns added monthly.
const live: GoalInputs = {
  ...base,
  target: 5_000_000,
  targetMonth: monthsUntilMonth("2027-12", today),
  startByCategory: { Equity: 2_195_071, Debt: 0, Gold: 0 },
  investedSoFar: 2_195_071,
  sipShareByCategory: { Equity: 80_000, Debt: 0, Gold: 0 },
  existingSip: 80_000,
};
const liveNeeded = requiredReturn(live, 80_000);
const worthAt = (inputs: GoalInputs, sip: number, rate: number) => projectGoal(withSingleReturn(inputs, rate), sip).at(-1) ?? 0;
ok(live.targetMonth === 12 && liveNeeded === 71.2, `requiredReturn: about 71% a year to reach ₹50 L by Dec 2027 (${liveNeeded}%)`);
ok(worthAt(live, 80_000, 71.2) >= 5_000_000 && worthAt(live, 80_000, 71.1) < 5_000_000, "requiredReturn: the smallest rate to 0.1% that gets there");
const reach = simulateReach(live, 80_000, 10);
ok(near(reach.worthAtTarget, 3_420_000, 5_000) && near(-reach.gapAtTarget, 1_580_000, 5_000), `at 10%: about ₹34.2 L by Dec 2027, ₹15.8 L short (${inrCompact(reach.worthAtTarget)}, ${inrCompact(-reach.gapAtTarget)} short)`);
ok(reach.monthAtRate === 27, `at 10% the target comes in about 27 months (${reach.monthAtRate})`);
const plainRun = runPlan({ ...DEFAULT_SIP_PLAN, target: 5_000_000 }, { invested: 2_195_071, monthlySip: 80_000 }, today);
ok(reach.monthWithNoReturns === 36 && plainRun.targetMonth === 36, "money put in only: 36 months (₹49.95 L after 35), the same month as runPlan's");
ok(requiredReturn({ ...live, target: 2_000_000 }, 80_000) === 0, "requiredReturn: already there with no returns → 0");
ok(requiredReturn({ ...live, target: 1e12 }, 80_000) === null, "requiredReturn: out of reach even at 100% a year → null");
ok(requiredReturn({ ...live, targetMonth: 0 }, 80_000) === null, "requiredReturn: a date already past → null");
const ratesBySip = [40_000, 80_000, 120_000, 200_000, 400_000].map((sip) => requiredReturn(live, sip) ?? Infinity);
ok(ratesBySip.every((rate, index) => index === 0 || rate <= ratesBySip[index - 1]), `requiredReturn: a bigger SIP never needs a higher return (${ratesBySip.join(" ≥ ")})`);

// ---------------------------------------------------------------- the chart draws the answer's own series
const sliderLine = reach.lines.find((line) => line.key === "atRate")!;
const forward = projectGoal(withSingleReturn(live, 10), 80_000, reach.horizon);
ok(sliderLine.values.length === reach.horizon && sliderLine.values.every((value, index) => value === forward[index]), "chart: the slider's line is projectGoal at that rate, month for month");
ok(sliderLine.values[live.targetMonth - 1] === reach.worthAtTarget && sliderLine.crossingMonth === reach.monthAtRate, "chart: the readout and the crossing dot come from the same line");
const putInLine = reach.lines.find((line) => line.key === "putIn")!;
ok(putInLine.values.every((value, index) => value === 2_195_071 + 80_000 * (index + 1)), "chart: money put in (0%) adds the SIP each month");
ok(!reach.lines.some((line) => line.key === "atNeeded"), "chart: a return needed above 30% isn't drawn");
const nearer = simulateReach({ ...live, targetMonth: 30 }, 80_000, 8);
ok(nearer.lines.some((line) => line.key === "atNeeded" && line.values.at(nearer.horizon >= 30 ? 29 : -1)! >= 4_999_000), "chart: a realistic return needed is drawn and reaches the target by the date");
ok(reach.horizon >= Math.max(live.targetMonth, reach.monthAtRate ?? 0) && reach.horizon <= 600, `chart: runs a little past the later of the date and the crossing (${reach.horizon} months)`);
const need = simulateNeed(base);
const needLine = need.lines.find((line) => line.key === "needed")!;
ok(needLine.values[base.targetMonth - 1] >= base.target && needLine.values[base.targetMonth - 1] === corpus(base, need.result.requiredSip), "\"What SIP do I need?\" chart: the needed line reaches the target at the date, equal to the answer");
ok(need.lines.find((line) => line.key === "today")!.values.every((value, index) => value === projectGoal(base, 40_000, need.horizon)[index]), "\"What SIP do I need?\" chart: today's line is projectGoal at today's SIP");
ok(chartHorizon(12, 27) === 30 && chartHorizon(60, null) === 75 && firstMonthReaching([1, 5, 9], 5) === 2 && firstMonthReaching([1, 2], 5) === null, "chartHorizon and firstMonthReaching");
const scheduled = projectGoal({ ...withSingleReturn(base, 0), sipSchedule: (count) => Array.from({ length: count }, (_, index) => (index < 2 ? 100_000 : 0)) }, 40_000, 4);
ok(scheduled.join(",") === [1_255_000, 1_355_000, 1_355_000, 1_355_000].join(","), "sipSchedule (Fine-tune changes) replaces the monthly SIP");
// "What SIP do I need?" with a Fine-tune change: ₹1 L a month for the first 12 months, then the SIP being solved for.
const withChange: GoalInputs = { ...base, sipSchedule: (count, monthlySip) => Array.from({ length: count }, (_, index) => (index < 12 ? 100_000 : monthlySip)) };
const neededWithChange = requiredSip(withChange);
ok(neededWithChange < needed && corpus(withChange, neededWithChange) >= base.target && corpus(withChange, neededWithChange - 1) < base.target, `a Fine-tune change of ₹1 L a month for a year lowers the SIP needed (₹${neededWithChange} vs ₹${needed}), still to the rupee`);
ok(projectGoal({ ...withChange, sipStartMonth: 3 }, 50_000, 3).join(",") === projectGoal({ ...withChange, sipSchedule: (count) => [0, 0, 100_000].slice(0, count) }, 0, 3).join(","), "a schedule still pays nothing before the SIP start month");
ok([10, 12.5, 71.25].map(formatRate).join(" ") === "10% 12.5% 71.3%", "formatRate");
// ---------------------------------------------------------------- when no SIP can be worked out (seen live: ₹17,47,62,66,66,667 a month)
// ₹21,95,071 put in, a Fine-tune change of ₹80,000 a month for Jan–Dec 2027, target ₹50 L by Dec 2027 at 0%.
const fixedYear = (fixedCount: number) => (count: number, monthlySip: number) => Array.from({ length: count }, (_, index) => (index < fixedCount ? 80_000 : monthlySip));
const liveFixed: GoalInputs = { ...withSingleReturn(live, 0), sipSchedule: fixedYear(12) };
const blocked = simulateGoal(liveFixed);
ok(!blocked.feasible && blocked.blockedBy === "fixedByChanges" && blocked.requiredSip === 0 && blocked.sipMonths === 0 && blocked.fixedMonths === 12, "a change covering every month to the date: no SIP to work out (fixedByChanges), not an absurd amount");
ok(blocked.corpusWithExisting === 3_155_071 && near(-blocked.surplus, 1_844_929, 1), "…and it still says what the change comes to: ₹31.55 L by then, ₹18.45 L short");
const partly = simulateGoal({ ...liveFixed, sipSchedule: fixedYear(8) });
ok(partly.feasible && partly.blockedBy === null && partly.fixedMonths === 8 && partly.sipMonths === 4 && partly.corpus >= 5_000_000 && projectGoal({ ...liveFixed, sipSchedule: fixedYear(8) }, partly.requiredSip - 1).at(-1)! < 5_000_000, `a change covering 8 of 12 months: the SIP covers the other 4 (₹${partly.requiredSip}), exact to the rupee`);
ok(partly.requiredSip === Math.ceil((5_000_000 - 2_195_071 - 8 * 80_000) / 4), "…at 0% that is the rest of the gap split over the 4 months");
const outOfReach = simulateGoal({ ...liveFixed, target: 1e15, sipSchedule: fixedYear(11) });
ok(!outOfReach.feasible && outOfReach.blockedBy === "outOfReach" && outOfReach.requiredSip === 0, "a target no SIP up to ₹1,000 crore a month can reach: outOfReach, not a huge number");
ok(simulateGoal({ ...base, sipStartMonth: 70 }).blockedBy === "sipStartsLate" && simulateGoal({ ...base, targetMonth: 0 }).blockedBy === "datePassed" && simulateGoal(base).blockedBy === null, "the other reasons: SIP starts after the date, date passed; none when feasible");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
