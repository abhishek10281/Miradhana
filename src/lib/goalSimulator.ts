/**
 * Goal simulator for Plan. Answers "What SIP do I need?" (the SIP
 * that reaches ₹X by a date) and "Can my SIP get me there?" (where a SIP gets
 * to at a return, and the return it needs), and builds the chart series each
 * answer is worked out from, so the chart always shows the simulation behind
 * the answer. Everything uses {@link growWithReturns}: projections start from
 * the money put in and returns are added monthly. Pure; tested in
 * scripts/test-goal-simulator.ts.
 */
import type { Category } from "./types";
import { growWithReturns, type CategoryReturns, type Compounding } from "./sipPlan";

/** Everything a goal projection needs. Months count from next month (1 = next month); money is in rupees. */
export interface GoalInputs {
  /** target corpus */
  target: number;
  /** month the target should be reached by, at its end (1 = next month) */
  targetMonth: number;
  /** what each fund type starts from: the money put in */
  startByCategory: Record<Category, number>;
  /** money put in so far (for total principal and gains, whatever the start is) */
  investedSoFar: number;
  /** how each month's SIP splits across fund types (today's SIPs by type) */
  sipShareByCategory: Record<Category, number>;
  /** annual return % per fund type */
  returns: CategoryReturns;
  compounding: Compounding;
  /** today's monthly SIP */
  existingSip: number;
  /** yearly step-up %, applied every 12 months from the first SIP month */
  stepUp: number;
  /** first month a SIP is paid (1 = next month) */
  sipStartMonth: number;
  /** one-time amount added at the start, split like the SIPs */
  lumpSum: number;
  /**
   * The SIP for each of the first `count` months for a given monthly SIP,
   * when the plan has its own schedule (yearly and per-fund step-ups, Fine-tune
   * changes and single months). When set it replaces the flat SIP and
   * `stepUp`; months before `sipStartMonth` still pay nothing.
   */
  sipSchedule?: (count: number, monthlySip: number) => number[];
}

/** One month of a goal schedule. */
interface GoalMonth {
  monthIndex: number;
  sip: number;
  /** money put in by the end of the month, the start included */
  putIn: number;
  /** worth at the end of the month */
  worth: number;
}

/** What the goal simulator answers. */
export interface GoalResult {
  /** false when no monthly SIP can answer the question; `blockedBy` says why */
  feasible: boolean;
  /**
   * Why there is no SIP to work out: the date has passed, the SIP starts after
   * the date, or Fine-tune changes (and single months) already set every
   * month's SIP up to the date, or no SIP up to ₹1,000 crore a month gets
   * there. null when feasible.
   */
  blockedBy: "datePassed" | "sipStartsLate" | "fixedByChanges" | "outOfReach" | null;
  /** months up to the date whose SIP the answer sets */
  sipMonths: number;
  /** months up to the date that Fine-tune changes or single months fix at their own amount */
  fixedMonths: number;
  /** monthly SIP needed to reach the target by the date (first year's amount; it steps up after) */
  requiredSip: number;
  existingSip: number;
  /** required minus existing, never below zero */
  additionalSip: number;
  /** money put in by the target date at the required SIP: so far + lump sum + SIPs */
  principal: number;
  /** worth at the target date at the required SIP */
  corpus: number;
  /** corpus minus principal */
  gains: number;
  /** worth at the target date if the SIP stays at today's amount */
  corpusWithExisting: number;
  /** corpusWithExisting minus target: below zero a shortfall, above zero a surplus */
  surplus: number;
  /** month today's SIP reaches the target (null if not within 50 years); later than targetMonth means the date has to move */
  monthWithExisting: number | null;
  /** month by month at the required SIP, to the target date */
  schedule: GoalMonth[];
}

/** Longest look-ahead for "when would today's SIP get there", in months (50 years). */
const MAX_MONTHS = 600;

/** The SIP in each of `count` months: nothing before the first SIP month, then `monthlySip` stepping up every 12 months. */
export function goalSips(inputs: Pick<GoalInputs, "stepUp" | "sipStartMonth">, monthlySip: number, count: number): number[] {
  const start = Math.max(1, Math.round(inputs.sipStartMonth));
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const monthIndex = index + 1;
    if (monthIndex < start) return 0;
    return Math.max(0, monthlySip) * Math.pow(1 + Math.max(0, inputs.stepUp) / 100, Math.floor((monthIndex - start) / 12));
  });
}

/** Start amounts with the lump sum added, split like the SIPs (or like the start amounts when no SIP runs). */
function startWithLumpSum(inputs: GoalInputs): Record<Category, number> {
  const categories = Object.keys(inputs.startByCategory) as Category[];
  const shareTotal = categories.reduce((total, category) => total + Math.max(0, inputs.sipShareByCategory[category] ?? 0), 0);
  const startTotal = categories.reduce((total, category) => total + Math.max(0, inputs.startByCategory[category]), 0);
  const lump = Math.max(0, inputs.lumpSum);
  return Object.fromEntries(
    categories.map((category) => {
      const share = shareTotal ? Math.max(0, inputs.sipShareByCategory[category] ?? 0) / shareTotal : startTotal ? Math.max(0, inputs.startByCategory[category]) / startTotal : category === "Equity" ? 1 : 0;
      return [category, Math.max(0, inputs.startByCategory[category]) + lump * share];
    }),
  ) as Record<Category, number>;
}

/** The SIP in each of `count` months: the plan's own schedule when it has one, otherwise {@link goalSips}. */
function sipsFor(inputs: GoalInputs, monthlySip: number, count: number): number[] {
  if (!inputs.sipSchedule) return goalSips(inputs, monthlySip, count);
  const schedule = inputs.sipSchedule(Math.max(0, count), Math.max(0, monthlySip));
  const start = Math.max(1, Math.round(inputs.sipStartMonth));
  return Array.from({ length: Math.max(0, count) }, (_, index) => (index + 1 < start ? 0 : Math.max(0, schedule[index] ?? 0)));
}

/** Worth at the end of each of `count` months at a given first-year monthly SIP. */
export function projectGoal(inputs: GoalInputs, monthlySip: number, count = inputs.targetMonth): number[] {
  const sips = sipsFor(inputs, monthlySip, count).map((sip) => ({ sip }));
  return growWithReturns(sips, startWithLumpSum(inputs), inputs.sipShareByCategory, inputs.returns, inputs.compounding);
}

/** Worth at the end of the target month at a given first-year monthly SIP. */
const corpusAt = (inputs: GoalInputs, monthlySip: number) => projectGoal(inputs, monthlySip).at(-1) ?? 0;

/**
 * The smallest first-year monthly SIP (to the rupee) that reaches the target
 * by the end of the target month. Zero when the start and lump sum already
 * get there. Binary search on the forward projection, so the reverse answer
 * always matches the forward one.
 */
export function requiredSip(inputs: GoalInputs): number {
  if (inputs.targetMonth < 1 || inputs.target <= 0) return 0;
  if (corpusAt(inputs, 0) >= inputs.target) return 0;
  if (inputs.sipStartMonth > inputs.targetMonth || sipMonthsBeforeTarget(inputs) === 0) return Number.POSITIVE_INFINITY;
  let low = 0;
  let high = Math.max(1000, inputs.target / inputs.targetMonth);
  while (corpusAt(inputs, high) < inputs.target && high < MAX_SEARCH_SIP) high *= 2;
  // No sensible SIP gets there (only a month or two are left to it): say so rather than answer with an absurd amount.
  if (corpusAt(inputs, high) < inputs.target) return Number.POSITIVE_INFINITY;
  for (let step = 0; step < 80 && high - low > 0.5; step++) {
    const middle = (low + high) / 2;
    if (corpusAt(inputs, middle) >= inputs.target) high = middle;
    else low = middle;
  }
  // `high` reaches the target and is within 0.5 of the exact threshold, so rounding it up can land one rupee too high: step back if that still reaches it.
  const roundedUp = Math.ceil(high);
  return roundedUp > 0 && corpusAt(inputs, roundedUp - 1) >= inputs.target ? roundedUp - 1 : roundedUp;
}

/** Highest monthly SIP the search tries (₹1,000 crore); beyond it the answer is "can't be reached by changing the SIP". */
const MAX_SEARCH_SIP = 1e10;

/**
 * How many months up to the target month take their SIP from the monthly SIP
 * being worked out. Months before the SIP start, and months a plan's own
 * schedule fixes at an amount (Fine-tune changes and single months), don't.
 */
function sipMonthsBeforeTarget(inputs: GoalInputs): number {
  const months = Math.max(0, inputs.targetMonth);
  const withoutSip = sipsFor(inputs, 0, months);
  const withSip = sipsFor(inputs, 1000, months);
  return withSip.filter((amount, index) => amount !== withoutSip[index]).length;
}

/** Forward and reverse answers for one goal; see {@link GoalResult}. */
export function simulateGoal(inputs: GoalInputs): GoalResult {
  const existingSip = Math.max(0, inputs.existingSip);
  const lump = Math.max(0, inputs.lumpSum);
  const withExisting = projectGoal(inputs, existingSip, MAX_MONTHS);
  const reachedAt = withExisting.findIndex((worth) => worth >= inputs.target);
  const monthWithExisting = inputs.target > 0 && reachedAt >= 0 ? reachedAt + 1 : null;
  if (inputs.targetMonth < 1) {
    return { feasible: false, blockedBy: "datePassed", sipMonths: 0, fixedMonths: 0, requiredSip: 0, existingSip, additionalSip: 0, principal: inputs.investedSoFar + lump, corpus: 0, gains: 0, corpusWithExisting: 0, surplus: 0, monthWithExisting, schedule: [] };
  }
  const required = requiredSip(inputs);
  const feasible = Number.isFinite(required);
  const sipMonths = sipMonthsBeforeTarget(inputs);
  const startMonth = Math.max(1, Math.round(inputs.sipStartMonth));
  const fixedMonths = Math.max(0, inputs.targetMonth - Math.max(0, startMonth - 1) - sipMonths);
  const blockedBy: GoalResult["blockedBy"] = feasible ? null : startMonth > inputs.targetMonth ? "sipStartsLate" : sipMonths === 0 ? "fixedByChanges" : "outOfReach";
  const sip = feasible ? required : 0;
  const sips = sipsFor(inputs, sip, inputs.targetMonth);
  const worth = projectGoal(inputs, sip);
  let putIn = inputs.investedSoFar + lump;
  const schedule = sips.map((amount, index) => {
    putIn += amount;
    return { monthIndex: index + 1, sip: amount, putIn, worth: worth[index] };
  });
  const corpus = worth.at(-1) ?? 0;
  const principal = schedule.at(-1)?.putIn ?? putIn;
  const corpusWithExisting = withExisting[inputs.targetMonth - 1] ?? 0;
  return {
    feasible,
    blockedBy,
    sipMonths,
    fixedMonths,
    requiredSip: sip,
    existingSip,
    additionalSip: Math.max(0, sip - existingSip),
    principal,
    corpus,
    gains: corpus - principal,
    corpusWithExisting,
    surplus: corpusWithExisting - inputs.target,
    monthWithExisting,
    schedule,
  };
}

/** The same inputs with one annual return % for every fund type. */
export function withSingleReturn(inputs: GoalInputs, ratePercent: number): GoalInputs {
  return { ...inputs, returns: { Equity: ratePercent, Debt: ratePercent, Gold: ratePercent } };
}

/** Highest annual return % {@link requiredReturn} searches up to. */
const MAX_RETURN = 100;

/**
 * The annual return % (one rate for every fund type, rounded up to 0.1%) at
 * which `monthlySip` reaches the target by the end of the target month. 0 when
 * the money put in gets there with no returns; null when even 100% a year
 * isn't enough or the date has passed. Bisection on {@link projectGoal}, so it
 * matches the forward projection.
 */
export function requiredReturn(inputs: GoalInputs, monthlySip: number): number | null {
  if (inputs.targetMonth < 1) return null;
  if (inputs.target <= 0) return 0;
  const reaches = (ratePercent: number) => (projectGoal(withSingleReturn(inputs, ratePercent), monthlySip).at(-1) ?? 0) >= inputs.target;
  if (reaches(0)) return 0;
  if (!reaches(MAX_RETURN)) return null;
  let low = 0;
  let high = MAX_RETURN;
  while (high - low > 0.01) {
    const middle = (low + high) / 2;
    if (reaches(middle)) high = middle;
    else low = middle;
  }
  // `high` reaches the target and is within 0.01 of the true threshold: round up to 0.1%, then step back if one step lower also reaches.
  const roundedUp = Math.ceil(high * 10 - 1e-9) / 10;
  const oneStepLower = Math.round((roundedUp - 0.1) * 10) / 10;
  return oneStepLower >= 0 && reaches(oneStepLower) ? oneStepLower : roundedUp;
}

/** First month (1 = next month) a series reaches the target; null if it never does or there is no target. */
export function firstMonthReaching(series: number[], target: number): number | null {
  if (target <= 0) return null;
  const index = series.findIndex((worth) => worth >= target);
  return index < 0 ? null : index + 1;
}

/** Months a simulation chart shows: a little past the later of the target month and the first crossing, in whole quarters (12 to 600). */
export function chartHorizon(targetMonth: number, crossingMonth: number | null): number {
  const last = Math.max(targetMonth, crossingMonth ?? targetMonth + 12);
  return Math.min(MAX_MONTHS, Math.max(12, Math.ceil((last + 3) / 3) * 3));
}

/** One line of a simulation chart: worth (or money put in) at the end of each month from next month. */
export interface SimulationLine {
  key: string;
  name: string;
  /** main: the answer's line (accent); compare: today's SIP (muted); needed: the return needed (thin dotted); putIn: money put in, no returns (dashed) */
  role: "main" | "compare" | "needed" | "putIn";
  values: number[];
  /** first month the line reaches the target, null if not within the chart */
  crossingMonth: number | null;
}

/** "What SIP do I need?": the answer and the chart lines it comes from. */
export interface NeedSimulation {
  result: GoalResult;
  horizon: number;
  lines: SimulationLine[];
}

/**
 * "What SIP do I need?" with its chart: the SIP needed (from
 * {@link simulateGoal}), and over the chart's months the worth at that SIP,
 * the worth at today's SIP and the money put in at the SIP needed.
 */
export function simulateNeed(inputs: GoalInputs): NeedSimulation {
  const result = simulateGoal(inputs);
  const neededSip = result.feasible ? result.requiredSip : 0;
  const todayLong = projectGoal(inputs, result.existingSip, MAX_MONTHS);
  const neededLong = projectGoal(inputs, neededSip, MAX_MONTHS);
  const horizon = chartHorizon(Math.max(1, inputs.targetMonth), firstMonthReaching(todayLong, inputs.target));
  const putIn = projectGoal(withSingleReturn(inputs, 0), neededSip, horizon);
  const line = (key: string, name: string, role: SimulationLine["role"], values: number[]): SimulationLine => ({ key, name, role, values, crossingMonth: firstMonthReaching(values, inputs.target) });
  return {
    result,
    horizon,
    lines: [
      line("needed", `At ₹${Math.round(neededSip).toLocaleString("en-IN")}/mo (needed)`, "main", neededLong.slice(0, horizon)),
      line("today", `At today's ₹${Math.round(result.existingSip).toLocaleString("en-IN")}/mo`, "compare", todayLong.slice(0, horizon)),
      line("putIn", `Money put in at ₹${Math.round(neededSip).toLocaleString("en-IN")}/mo`, "putIn", putIn),
    ],
  };
}

/** Returns needed above this % a year are not drawn on the chart. */
const MAX_DRAWN_RETURN = 30;

/** "Can my SIP get me there?": where the SIP gets at the chosen return, the return it needs, and the chart lines. */
export interface ReachSimulation {
  /** worth at the end of the target month at the chosen return */
  worthAtTarget: number;
  /** worth minus target at the target month: below zero a shortfall */
  gapAtTarget: number;
  /** month the chosen return reaches the target (null: not within 50 years) */
  monthAtRate: number | null;
  /** see {@link requiredReturn} */
  neededReturn: number | null;
  /** month the money put in alone (no returns) reaches the target (null: not within 50 years) */
  monthWithNoReturns: number | null;
  horizon: number;
  lines: SimulationLine[];
}

/**
 * "Can my SIP get me there?" at `ratePercent` a year: worth at the target
 * date and the gap, the month the target is reached, the return needed by
 * the date, the month money put in alone reaches it, and the chart lines
 * (at the chosen rate, at the rate needed when it is 30% or less, and money
 * put in at 0%). All from {@link projectGoal}.
 */
export function simulateReach(inputs: GoalInputs, monthlySip: number, ratePercent: number): ReachSimulation {
  const atRateLong = projectGoal(withSingleReturn(inputs, ratePercent), monthlySip, MAX_MONTHS);
  const putInLong = projectGoal(withSingleReturn(inputs, 0), monthlySip, MAX_MONTHS);
  const monthAtRate = firstMonthReaching(atRateLong, inputs.target);
  const monthWithNoReturns = firstMonthReaching(putInLong, inputs.target);
  const neededReturn = requiredReturn(inputs, monthlySip);
  const targetMonth = Math.max(1, inputs.targetMonth);
  const horizon = chartHorizon(targetMonth, monthAtRate);
  const worthAtTarget = atRateLong[targetMonth - 1] ?? 0;
  const line = (key: string, name: string, role: SimulationLine["role"], values: number[]): SimulationLine => ({ key, name, role, values, crossingMonth: firstMonthReaching(values, inputs.target) });
  const lines = [line("atRate", `At ${formatRate(ratePercent)}`, "main", atRateLong.slice(0, horizon))];
  if (neededReturn != null && neededReturn > 0 && neededReturn <= MAX_DRAWN_RETURN && neededReturn !== ratePercent) {
    lines.push(line("atNeeded", `At ${formatRate(neededReturn)} (needed)`, "needed", projectGoal(withSingleReturn(inputs, neededReturn), monthlySip, horizon)));
  }
  lines.push(line("putIn", "Money put in (0%)", "putIn", putInLong.slice(0, horizon)));
  return { worthAtTarget, gapAtTarget: worthAtTarget - inputs.target, monthAtRate, neededReturn, monthWithNoReturns, horizon, lines };
}

/** "10%", "12.5%", "71.3%" */
export function formatRate(ratePercent: number): string {
  return `${Number(ratePercent.toFixed(1))}%`;
}

/** Months from `today`'s month to a "YYYY-MM" month (next month = 1; this month or earlier = 0 or less). */
export function monthsUntilMonth(month: string, today = new Date()): number {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return 0;
  return (year - today.getFullYear()) * 12 + (monthNumber - 1 - today.getMonth());
}

/** "YYYY-MM" for the month `monthsAhead` after `today`'s month. */
export function monthKey(monthsAhead: number, today = new Date()): string {
  const date = new Date(today.getFullYear(), today.getMonth() + monthsAhead, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
