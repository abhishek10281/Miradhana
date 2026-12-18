import type { Category, Fund, SimParams } from "./types";

/** Projected position at the end of one simulated year. */
interface YearPoint {
  year: number;
  corpus: number;
  invested: number;
  real: number;
}

/** Corpus thresholds to watch: ₹50 L, ₹75 L, ₹1 Cr … ₹10 Cr, then on to ₹100 Cr for bigger SIPs. */
export const THRESHOLDS = [5e6, 7.5e6, 1e7, 1.5e7, 2e7, 3e7, 5e7, 7.5e7, 1e8, 1.5e8, 2e8, 3e8, 5e8, 7.5e8, 1e9];

/** Result of one simulation: yearly points and the month each corpus threshold is crossed. */
export interface SimResult {
  points: YearPoint[];
  /** threshold -> first month (1-based, from now) the nominal corpus reaches it; absent if not within horizon. */
  crossings: Record<number, number>;
}

const CATS: Category[] = ["Equity", "Debt", "Gold"];

/** The annual return % each fund type grows at: the one rate set in Plan, or the rates by type when that's switched on. */
export function effectiveReturns(simParams: Pick<SimParams, "returns" | "singleReturn">): Record<Category, number> {
  if (simParams.singleReturn == null) return simParams.returns;
  const rate = Math.max(0, simParams.singleReturn);
  return { Equity: rate, Debt: rate, Gold: rate };
}

/** Monthly compounding rate equal to an annual return in percent (12% a year → about 0.949% a month). */
const monthlyRateFor = (annualPercent: number): number => Math.pow(1 + annualPercent / 100, 1 / 12) - 1;

/** Invested, current value and monthly SIP per category (equity, debt, gold). */
export function categoryTotals(funds: Fund[]) {
  const totals: Record<Category, { invested: number; current: number; sip: number }> = {
    Equity: { invested: 0, current: 0, sip: 0 },
    Debt: { invested: 0, current: 0, sip: 0 },
    Gold: { invested: 0, current: 0, sip: 0 },
  };
  for (const fund of funds) {
    totals[fund.category].invested += fund.invested;
    totals[fund.category].current += fund.current;
    totals[fund.category].sip += fund.sip;
  }
  return totals;
}

/**
 * Month-by-month projection that starts from the INVESTED amount per category
 * (market gains to date are deliberately ignored).
 *
 * - Debt SIPs stay flat. Equity and gold SIPs step up yearly by `stepUp`%,
 *   unless `stepUpByFund` sets a fund's own yearly step-up (SIP planner).
 * - `extraEquity` is added to the equity SIP (scenario B).
 */
export function simulate(
  funds: Fund[],
  simParams: SimParams,
  extra: number,
  stepUpByFund: Record<string, number> = {},
): SimResult {
  const totals = categoryTotals(funds);
  const balance: Record<Category, number> = { Equity: totals.Equity.invested, Debt: totals.Debt.invested, Gold: totals.Gold.invested };
  // Each fund's SIP steps up at its own yearly rate when one is set; otherwise
  // equity and gold follow the simulator's step-up and debt stays flat.
  const fundSips = funds.map((fund) => ({
    category: fund.category,
    amount: fund.sip,
    yearlyRate: Math.max(0, stepUpByFund[fund.id] ?? (fund.category === "Debt" ? 0 : simParams.stepUp)),
  }));
  let extraEquity = extra;
  const sipOf = (category: Category) => fundSips.filter((fundSip) => fundSip.category === category).reduce((total, fundSip) => total + fundSip.amount, 0) + (category === "Equity" ? extraEquity : 0);
  const sip: Record<Category, number> = { Equity: sipOf("Equity"), Debt: sipOf("Debt"), Gold: sipOf("Gold") };
  const projectedReturns = effectiveReturns(simParams);
  const monthlyRateOf = (category: Category) => monthlyRateFor(projectedReturns[category]);
  let invested = totals.Equity.invested + totals.Debt.invested + totals.Gold.invested;
  const points: YearPoint[] = [{ year: 0, corpus: invested, invested, real: invested }];
  const crossings: Record<number, number> = {};

  for (let month = 1; month <= simParams.years * 12; month++) {
    for (const category of CATS) {
      balance[category] = balance[category] * (1 + monthlyRateOf(category)) + sip[category];
      invested += sip[category];
    }
    const now = balance.Equity + balance.Debt + balance.Gold;
    for (const threshold of THRESHOLDS) if (crossings[threshold] === undefined && now >= threshold) crossings[threshold] = month;
    if (month % 12 === 0) {
      const corpus = now;
      points.push({
        year: month / 12,
        corpus,
        invested,
        real: corpus / Math.pow(1 + simParams.inflation / 100, month / 12),
      });
      for (const fundSip of fundSips) fundSip.amount *= 1 + fundSip.yearlyRate / 100;
      extraEquity *= 1 + simParams.stepUp / 100;
      for (const category of CATS) sip[category] = sipOf(category);
    }
  }
  return { points, crossings };
}
