/**
 * SIP planner: "when will I have put in ₹X?". Counts the money you put in
 * (what you control), month by month, from today's SIP with a yearly
 * step-up, optional changes for a stretch of months and single-month
 * amounts. `growWithReturns` adds the "with returns" line for the chart.
 * Pure; tested in scripts/test-sip-plan.ts and scripts/test-planning.ts.
 */
import type { Category } from "./types";

/** A change to the monthly SIP for a stretch of months; when it ends the SIP goes back to the monthly SIP. */
export interface SipPhase {
  id: string;
  /** monthly amount during this change */
  amount: number;
  /** how many months it lasts */
  months: number;
}

/** How returns are added: every month on everything so far (what Plan uses), or once a year on what was there at the start of the year. */
export type Compounding = "yearly" | "monthly";

/** What a projection starts from. Plan always starts from the money put in (gains to date left out); "value" survives only in old saved plans. */
type StartFrom = "invested" | "value";

/** What the planner keeps between visits. The monthly SIP itself always comes from Kite. */
export interface SipPlan {
  /** target for money put in, in rupees; 0 = none */
  target: number;
  /** yearly step-up % for every running SIP */
  stepUp: number;
  /** Fine-tune: a fund's own yearly step-up %, used instead of `stepUp` for that fund (fund id → %) */
  stepUps: Record<string, number>;
  /** Fine-tune: changes from next month, in order */
  phases: SipPhase[];
  /** Fine-tune: single-month amounts (month number, 1 = next month → amount) */
  overrides: Record<number, number>;
  /** how returns are added: always "monthly" now; kept so older saved plans still load (see {@link Compounding}) */
  compounding: Compounding;
  /** what projections start from: always "invested" now; kept so older saved plans still load (see {@link StartFrom}) */
  startFrom: StartFrom;
  /** the month the target should be reached by ("YYYY-MM"), null = 5 years from now; used by both questions */
  goalMonth: string | null;
  /** "What SIP do I need?": one-time amount added now */
  lumpSum: number;
  /** "What SIP do I need?": first month of the SIP ("YYYY-MM"), null = next month */
  sipStartMonth: string | null;
}

export const DEFAULT_SIP_PLAN: SipPlan = { target: 5_000_000, stepUp: 0, stepUps: {}, phases: [], overrides: {}, compounding: "monthly", startFrom: "invested", goalMonth: null, lumpSum: 0, sipStartMonth: null };

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const numberOr = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/**
 * A saved plan in today's shape. Earlier versions also stored a monthly SIP
 * and money put in that overrode Kite's figures, an "after the changes" rule
 * and a chart length: those are dropped, so the planner always starts from Kite.
 * Returns are always added monthly and projections always start from the money
 * put in, whatever an older plan saved.
 */
export function normalizeSipPlan(saved: unknown): SipPlan {
  if (!isRecord(saved)) return DEFAULT_SIP_PLAN;
  const numbers = (value: unknown) =>
    isRecord(value) ? Object.fromEntries(Object.entries(value).filter(([, amount]) => typeof amount === "number" && Number.isFinite(amount))) as Record<string, number> : {};
  const phases = Array.isArray(saved.phases)
    ? saved.phases.filter((phase): phase is SipPhase => isRecord(phase) && typeof phase.id === "string" && typeof phase.amount === "number" && typeof phase.months === "number")
    : [];
  return {
    target: Math.max(0, numberOr(saved.target, DEFAULT_SIP_PLAN.target)),
    stepUp: Math.min(50, Math.max(0, numberOr(saved.stepUp, 0))),
    stepUps: numbers(saved.stepUps),
    phases: phases.map(({ id, amount, months }) => ({ id, amount, months })),
    overrides: numbers(saved.overrides) as unknown as Record<number, number>,
    compounding: "monthly",
    startFrom: "invested",
    goalMonth: typeof saved.goalMonth === "string" && /^\d{4}-\d{2}$/.test(saved.goalMonth) ? saved.goalMonth : null,
    lumpSum: Math.max(0, numberOr(saved.lumpSum, 0)),
    sipStartMonth: typeof saved.sipStartMonth === "string" && /^\d{4}-\d{2}$/.test(saved.sipStartMonth) ? saved.sipStartMonth : null,
  };
}

/** A running SIP as the planner sees it: which fund and how much a month. */
export interface FundSip {
  id: string;
  sip: number;
}

/** A fund's yearly step-up %: its own Fine-tune value when set, otherwise the one for every SIP. */
export const fundStepUp = (plan: Pick<SipPlan, "stepUp" | "stepUps">, fundId: string) => Math.max(0, plan.stepUps[fundId] ?? plan.stepUp);

/**
 * The monthly SIP in month n once yearly step-ups apply: each fund's share of
 * `base` grows by its own step-up every 12 months (months 1-12 are year 0,
 * 13-24 year 1, ...). With no per-fund SIPs, `base` steps up by `plan.stepUp`.
 */
export function steppedBase(base: number, fundSips: FundSip[], plan: Pick<SipPlan, "stepUp" | "stepUps">, monthIndex: number): number {
  const yearsElapsed = Math.floor((Math.max(1, monthIndex) - 1) / 12);
  if (!yearsElapsed) return base;
  const fundTotal = fundSips.reduce((total, fundSip) => total + Math.max(0, fundSip.sip), 0);
  if (!fundTotal) return Math.round(base * Math.pow(1 + Math.max(0, plan.stepUp) / 100, yearsElapsed));
  const factor = fundSips.reduce((total, fundSip) => total + (Math.max(0, fundSip.sip) / fundTotal) * Math.pow(1 + fundStepUp(plan, fundSip.id) / 100, yearsElapsed), 0);
  return Math.round(base * factor);
}

/** Longest search for a target, in months (50 years). */
const MAX_MONTHS = 600;
/** Months shown when there is no target, or it can't be reached. */
const DEFAULT_HORIZON = 36;

/** One month of the plan. */
export interface PlanMonth {
  /** 1 = next month */
  monthIndex: number;
  /** first day of that month */
  date: Date;
  sip: number;
  /** cumulative put in at the end of the month */
  invested: number;
  /** a single-month amount typed in the table */
  overridden: boolean;
  /** index of the change this month falls in, or null */
  phase: number | null;
}

/** First day of the month `monthsAhead` months after `today`'s month (1 → next month). */
const monthStart = (today: Date, monthsAhead: number) => new Date(today.getFullYear(), today.getMonth() + monthsAhead, 1);

/** The SIP for month n under the plan. `base` is the monthly SIP for that month (after any step-up). */
export function sipFor(plan: Pick<SipPlan, "phases" | "overrides">, base: number, monthIndex: number): { amount: number; overridden: boolean; phase: number | null } {
  if (plan.overrides[monthIndex] != null) return { amount: Math.max(0, plan.overrides[monthIndex]), overridden: true, phase: null };
  let start = 1;
  for (let phaseIndex = 0; phaseIndex < plan.phases.length; phaseIndex++) {
    const phaseLength = Math.max(0, Math.round(plan.phases[phaseIndex].months));
    if (monthIndex >= start && monthIndex < start + phaseLength) return { amount: Math.max(0, plan.phases[phaseIndex].amount), overridden: false, phase: phaseIndex };
    start += phaseLength;
  }
  return { amount: base, overridden: false, phase: null };
}

/** Months to show: through the target month and a little past it, in whole half-years (12 to 600); 36 with no reachable target. */
function planHorizon(targetMonth: number | null): number {
  if (targetMonth == null) return DEFAULT_HORIZON;
  return Math.min(MAX_MONTHS, Math.max(12, Math.ceil((targetMonth + 3) / 6) * 6));
}

/** Where the plan starts: Kite's money put in, monthly SIP and running SIPs by fund. */
export interface PlanStart {
  /** money put in so far */
  invested: number;
  /** monthly SIP the plan starts from */
  monthlySip: number;
  /** running SIPs by fund; step-ups are weighted by each fund's share of the SIP total */
  fundSips?: FundSip[];
}

/** SIP planner answer: the target month and what goes in by then, plus every month shown. */
export interface PlanResult {
  /** months shown (chart and table), from next month */
  months: PlanMonth[];
  start: number;
  base: number;
  /** month the target is reached (1 = next month; 0 = already there), null if not within 50 years or no target */
  targetMonth: number | null;
  targetDate: Date | null;
  /** put in by the end of the target month */
  investedByTarget: number | null;
  /** average SIP a month from next month to the target month */
  averageToTarget: number | null;
}

/**
 * Run the SIP planner month by month from the money already put in, and find
 * the month the target is reached. Shows {@link planHorizon} months.
 */
export function runPlan(plan: SipPlan, planStart: PlanStart, today = new Date()): PlanResult {
  const start = Math.max(0, planStart.invested);
  const base = Math.max(0, planStart.monthlySip);
  const target = Math.max(0, plan.target);
  const fundSips = planStart.fundSips ?? [];
  const all: PlanMonth[] = [];
  let invested = start;
  let targetMonth: number | null = target && start >= target ? 0 : null;
  for (let monthIndex = 1; monthIndex <= MAX_MONTHS; monthIndex++) {
    const sip = sipFor(plan, steppedBase(base, fundSips, plan, monthIndex), monthIndex);
    invested += sip.amount;
    all.push({ monthIndex, date: monthStart(today, monthIndex), sip: sip.amount, invested, overridden: sip.overridden, phase: sip.phase });
    if (targetMonth == null && target && invested >= target) targetMonth = monthIndex;
    if (monthIndex >= planHorizon(targetMonth) && (targetMonth != null || !target || monthIndex >= MAX_MONTHS)) break;
  }
  const months = all.slice(0, planHorizon(targetMonth));
  const investedByTarget = targetMonth == null ? null : targetMonth === 0 ? start : all[targetMonth - 1].invested;
  return {
    months,
    start,
    base,
    targetMonth,
    targetDate: targetMonth == null ? null : targetMonth === 0 ? new Date(today) : monthStart(today, targetMonth),
    investedByTarget,
    averageToTarget: targetMonth == null || targetMonth === 0 || investedByTarget == null ? null : (investedByTarget - start) / targetMonth,
  };
}

/** Annual return % by fund type. */
export type CategoryReturns = Record<Category, number>;

/**
 * Worth at the end of each planned month with returns. `yearly` (default)
 * credits returns once a year, not on each SIP: plan years run from next
 * month in blocks of 12; at the end of each block what each fund type held at
 * the start of the year grows by its annual return, and the SIPs paid during
 * the year are added as they are (they start earning the next year). Between
 * year ends, worth is the start-of-year worth plus the year's SIPs so far.
 * `monthly` compounds every month at the monthly rate equal to the annual
 * return, with each SIP added at the month's end. Each fund type starts from
 * `startByCategory` (money put in, or today's value) and gets its share of
 * each SIP (its share of today's SIPs; of the start amount when no SIP runs;
 * all equity when there is neither).
 */
export function growWithReturns(months: Pick<PlanMonth, "sip">[], startByCategory: Record<Category, number>, sipByCategory: Record<Category, number>, returns: CategoryReturns, compounding: Compounding = "yearly"): number[] {
  const categories = Object.keys(startByCategory) as Category[];
  const sipTotal = categories.reduce((total, category) => total + Math.max(0, sipByCategory[category] ?? 0), 0);
  const startTotal = categories.reduce((total, category) => total + Math.max(0, startByCategory[category]), 0);
  const shareOf = (category: Category) =>
    sipTotal ? Math.max(0, sipByCategory[category] ?? 0) / sipTotal : startTotal ? Math.max(0, startByCategory[category]) / startTotal : category === "Equity" ? 1 : 0;
  if (compounding === "monthly") {
    const balance = Object.fromEntries(categories.map((category) => [category, Math.max(0, startByCategory[category])])) as Record<Category, number>;
    const monthlyRate = Object.fromEntries(categories.map((category) => [category, Math.pow(1 + (returns[category] ?? 0) / 100, 1 / 12) - 1])) as Record<Category, number>;
    return months.map((month) => {
      for (const category of categories) balance[category] = balance[category] * (1 + monthlyRate[category]) + month.sip * shareOf(category);
      return categories.reduce((total, category) => total + balance[category], 0);
    });
  }
  const yearStart = Object.fromEntries(categories.map((category) => [category, Math.max(0, startByCategory[category])])) as Record<Category, number>;
  const paidThisYear = Object.fromEntries(categories.map((category) => [category, 0])) as Record<Category, number>;
  return months.map((month, index) => {
    for (const category of categories) paidThisYear[category] += month.sip * shareOf(category);
    if ((index + 1) % 12 === 0) {
      for (const category of categories) {
        yearStart[category] = yearStart[category] * (1 + (returns[category] ?? 0) / 100) + paidThisYear[category];
        paidThisYear[category] = 0;
      }
    }
    return categories.reduce((total, category) => total + yearStart[category] + paidThisYear[category], 0);
  });
}

/** One plan year in the table: SIPs paid that year, money put in by its end, returns credited at its end and worth then. */
export interface PlanYear {
  /** 1 = the 12 months from next month */
  year: number;
  from: Date;
  to: Date;
  sipsThisYear: number;
  investedByEnd: number;
  returnsThisYear: number;
  worthAtEnd: number;
}

/** The plan's months and worth (from {@link growWithReturns}) grouped into plan years; a last part-year is included as it stands. */
export function planYears(months: Pick<PlanMonth, "date" | "sip" | "invested">[], worth: number[], startWorth: number): PlanYear[] {
  const years: PlanYear[] = [];
  let previousWorth = startWorth;
  for (let first = 0; first < months.length; first += 12) {
    const block = months.slice(first, first + 12);
    const last = first + block.length - 1;
    const sipsThisYear = block.reduce((total, month) => total + month.sip, 0);
    const worthAtEnd = worth[last];
    years.push({ year: first / 12 + 1, from: block[0].date, to: block[block.length - 1].date, sipsThisYear, investedByEnd: block[block.length - 1].invested, returnsThisYear: worthAtEnd - previousWorth - sipsThisYear, worthAtEnd });
    previousWorth = worthAtEnd;
  }
  return years;
}

/** When the money is worth the target with returns: the month, what's been put in by then and what it's worth. */
export interface WorthResult {
  /** month the worth first reaches the target (1 = next month; 0 = already there), null if not within 50 years or no target */
  targetMonth: number | null;
  targetDate: Date | null;
  /** money put in by the end of that month */
  investedByThen: number | null;
  /** worth at the end of that month */
  worthByThen: number | null;
}

/**
 * The month the money is worth the target, with returns. Starts from the
 * money put in (gains to date left out, as everywhere in Miradhana), adds the
 * plan's SIP each month (changes, single months and step-ups, as in
 * {@link runPlan}) split by fund type, and adds each type's annual return as
 * {@link growWithReturns} does for `plan.compounding`. `investedByCategory` is
 * the starting amount: the money put in by fund type. Looks up to 50 years ahead.
 */
export function whenWorthReaches(plan: SipPlan, planStart: PlanStart, investedByCategory: Record<Category, number>, sipByCategory: Record<Category, number>, returns: CategoryReturns, today = new Date()): WorthResult {
  const compounding = plan.compounding ?? "monthly";
  const target = Math.max(0, plan.target);
  const start = Math.max(0, planStart.invested);
  if (!target) return { targetMonth: null, targetDate: null, investedByThen: null, worthByThen: null };
  const startWorth = Object.values(investedByCategory).reduce((total, amount) => total + Math.max(0, amount), 0);
  if (startWorth >= target || start >= target) return { targetMonth: 0, targetDate: new Date(today), investedByThen: start, worthByThen: Math.max(startWorth, start) };
  const months = planSips(plan, planStart, MAX_MONTHS);
  const worth = growWithReturns(months, investedByCategory, sipByCategory, returns, compounding);
  const hit = worth.findIndex((value) => value >= target);
  if (hit < 0) return { targetMonth: null, targetDate: null, investedByThen: null, worthByThen: null };
  const investedByThen = start + months.slice(0, hit + 1).reduce((total, month) => total + month.sip, 0);
  return { targetMonth: hit + 1, targetDate: monthStart(today, hit + 1), investedByThen, worthByThen: worth[hit] };
}

/** The plan's SIP for each of the next `count` months (changes, single months and step-ups applied), from next month. */
export function planSips(plan: SipPlan, planStart: PlanStart, count: number): Pick<PlanMonth, "sip">[] {
  const base = Math.max(0, planStart.monthlySip);
  const fundSips = planStart.fundSips ?? [];
  return Array.from({ length: Math.max(0, count) }, (_, index) => ({ sip: sipFor(plan, steppedBase(base, fundSips, plan, index + 1), index + 1).amount }));
}

/** For each mark, the first month (1 = next month) a worth series reaches it; marks never reached are left out. */
export function firstCrossings(worth: number[], marks: number[]): Record<number, number> {
  const crossings: Record<number, number> = {};
  for (const mark of marks) {
    const index = worth.findIndex((value) => value >= mark);
    if (index >= 0) crossings[mark] = index + 1;
  }
  return crossings;
}

/** A saved version of the plan, to come back to or compare: the plan, any monthly SIP typed in, and the return used. */
export interface SavedPlan {
  id: string;
  name: string;
  /** ISO time it was saved */
  savedAt: string;
  plan: SipPlan;
  /** monthly SIP typed in when it was saved; null = Kite's figure at the time it's opened */
  monthlySip: number | null;
  /** one annual return %; null = the rates by fund type in `returns` */
  singleReturn: number | null;
  returns: CategoryReturns;
}

/** Saved plans as stored, cleaned up: anything malformed is dropped, the rest normalised. */
export function normalizeSavedPlans(saved: unknown): SavedPlan[] {
  if (!Array.isArray(saved)) return [];
  return saved
    .filter((entry): entry is Record<string, unknown> => isRecord(entry) && typeof entry.id === "string" && typeof entry.name === "string")
    .map((entry) => {
      const returns = isRecord(entry.returns) ? entry.returns : {};
      return {
        id: entry.id as string,
        name: (entry.name as string).slice(0, 80),
        savedAt: typeof entry.savedAt === "string" ? entry.savedAt : new Date(0).toISOString(),
        plan: normalizeSipPlan(entry.plan),
        monthlySip: typeof entry.monthlySip === "number" && Number.isFinite(entry.monthlySip) ? Math.max(0, entry.monthlySip) : null,
        singleReturn: entry.singleReturn == null ? null : numberOr(entry.singleReturn, 10),
        returns: { Equity: numberOr(returns.Equity, 12), Debt: numberOr(returns.Debt, 7), Gold: numberOr(returns.Gold, 9) },
      };
    });
}

/** Above this many times the usual SIP, a month or a change is flagged as unusual. */
const UNUSUAL_MULTIPLE = 3;
/** A yearly step-up above this % is flagged. */
const UNUSUAL_STEP_UP = 25;

/**
 * Plain-language warnings about contributions that look unusual: a single
 * month or a change far above the usual SIP (3×) or at zero, and step-ups
 * above 25% a year. `base` is the monthly SIP the plan starts from.
 */
export function contributionWarnings(plan: SipPlan, base: number, today = new Date()): string[] {
  const warnings: string[] = [];
  const label = (monthIndex: number) => monthStart(today, monthIndex).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  const usual = Math.max(0, base);
  const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString("en-IN")}`;
  for (const [monthText, amount] of Object.entries(plan.overrides).sort(([first], [second]) => Number(first) - Number(second))) {
    const monthIndex = Number(monthText);
    if (amount === 0 && usual > 0) warnings.push(`${label(monthIndex)}: no SIP that month.`);
    else if (usual > 0 && amount > usual * UNUSUAL_MULTIPLE) warnings.push(`${label(monthIndex)}: ${rupees(amount)} is ${(amount / usual).toFixed(1)}× your usual ${rupees(usual)}.`);
  }
  let start = 1;
  plan.phases.forEach((phase, index) => {
    if (phase.amount === 0 && usual > 0) warnings.push(`Change ${index + 1} (from ${label(start)}): no SIP for ${phase.months} months.`);
    else if (usual > 0 && phase.amount > usual * UNUSUAL_MULTIPLE) warnings.push(`Change ${index + 1} (from ${label(start)}): ${rupees(phase.amount)} a month is ${(phase.amount / usual).toFixed(1)}× your usual SIP.`);
    start += Math.max(0, Math.round(phase.months));
  });
  if (plan.stepUp > UNUSUAL_STEP_UP) warnings.push(`A ${plan.stepUp}% step-up every year compounds fast: the SIP doubles in about ${Math.ceil(Math.log(2) / Math.log(1 + plan.stepUp / 100))} years.`);
  const steepFunds = Object.values(plan.stepUps).filter((percent) => percent > UNUSUAL_STEP_UP).length;
  if (steepFunds) warnings.push(`${steepFunds} ${steepFunds === 1 ? "fund steps" : "funds step"} up more than ${UNUSUAL_STEP_UP}% a year.`);
  return warnings;
}

/** "2 yrs 8 mos" */
export function durationLabel(months: number): string {
  if (months <= 0) return "already there";
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  return [years ? `${years} ${years === 1 ? "yr" : "yrs"}` : "", remainingMonths ? `${remainingMonths} ${remainingMonths === 1 ? "mo" : "mos"}` : ""].filter(Boolean).join(" ");
}
