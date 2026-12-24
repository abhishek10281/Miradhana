import "server-only";
import { answered, db } from "@/lib/db";
import { DEFAULT_SIM } from "@/lib/simDefaults";
import { lastSnapshot } from "@/lib/portfolioDb";
import { trackedHoldings } from "@/lib/returnsDb";
import {
  compareScenarios,
  drift,
  fireYear,
  fyOf,
  monthTotal,
  netWorth,
  portfolioTrackedReturn,
  sipChecks,
  taxView,
  trackedReturn,
  type Asset,
  type FireInputs,
  type MonthlySpend,
  type MoveRow,
  type Scenario,
  type SipRow,
  type Split,
} from "@/lib/insights";
import type { Fund, SimParams } from "@/lib/types";

/**
 * Server-side Finance: everything worked out from the database alone, so the
 * same numbers are available to the app, to scripts and to other clients
 * through /api/finance/*. Uses the latest saved snapshot (refreshed whenever
 * /api/portfolio fetches from Kite) and the user's saved settings.
 */

type State = {
  sim: SimParams;
  sipOverrides: Record<string, number>;
  targetSplit: Split | null;
  fire: FireInputs;
  bookedGains: Record<string, number>;
  scenarios: Scenario[];
  assets: Asset[];
  spending: MonthlySpend;
  monthlyIncome: number;
};

async function loadState(userId: string): Promise<State> {
  const saved = answered(await db()!.from("app_state").select("key, value").eq("user_id", userId));
  const values = Object.fromEntries((saved ?? []).map((row) => [row.key, row.value])) as Partial<State>;
  return {
    sim: { ...DEFAULT_SIM, ...(values.sim ?? {}), returns: { ...DEFAULT_SIM.returns, ...(values.sim?.returns ?? {}) } },
    sipOverrides: values.sipOverrides ?? {},
    targetSplit: values.targetSplit ?? null,
    fire: { monthlyExpense: 0, withdrawalRate: 3.5, ...(values.fire ?? {}) },
    bookedGains: values.bookedGains ?? {},
    scenarios: Array.isArray(values.scenarios) ? values.scenarios : [],
    assets: Array.isArray(values.assets) ? values.assets : [],
    spending: values.spending ?? {},
    monthlyIncome: typeof values.monthlyIncome === "number" ? values.monthlyIncome : 0,
  };
}

/** Funds from the latest snapshot with SIP amounts (Kite's, or the user's own edits). */
export async function loadPortfolio(userId: string, savedState?: State) {
  const state = savedState ?? (await loadState(userId));
  const snapshot = await lastSnapshot(userId);
  const funds: Fund[] = (snapshot?.funds ?? []).map((holding) => {
    const sipInfo = snapshot!.sips[holding.id];
    return { ...holding, sip: state.sipOverrides[holding.id] ?? sipInfo?.amount ?? 0, sipEstimated: false, sipStatus: sipInfo?.status, sipStepUp: sipInfo?.stepUp ?? false, sipPausedAmount: sipInfo?.pausedAmount };
  });
  const stocks = snapshot?.stocks ?? [];
  const sum = (holdings: { invested: number; current: number }[]) => ({ invested: holdings.reduce((total, holding) => total + holding.invested, 0), current: holdings.reduce((total, holding) => total + holding.current, 0) });
  return { asOf: snapshot?.asOf ?? null, funds, stocks, sips: snapshot?.sips ?? {}, fundsTotal: sum(funds), stocksTotal: sum(stocks), monthlySip: funds.reduce((total, fund) => total + fund.sip, 0) };
}

/** Everything behind `/api/finance/insights`: returns, rebalancing, FIRE, tax view and SIP checks for one user. */
export async function financeInsights(userId: string) {
  const state = await loadState(userId);
  const portfolio = await loadPortfolio(userId, state);
  const client = db()!;
  const [tracked, { data: sips }, { data: moves }, { data: first }] = await Promise.all([
    trackedHoldings(userId),
    client.from("sips").select("fund_id, fund, amount, status").eq("user_id", userId),
    client.from("investments").select("at, kind, instrument_id, type, amount").eq("user_id", userId).eq("type", "invest").order("at", { ascending: false }).limit(2000),
    client.from("snapshots").select("taken_at").eq("user_id", userId).order("taken_at", { ascending: true }).limit(1).maybeSingle(),
  ]);
  const now: Record<string, number> = {};
  for (const fund of portfolio.funds) now[`mf:${fund.id}`] = fund.current;
  for (const stockHolding of portfolio.stocks) now[`stock:${stockHolding.symbol}`] = stockHolding.current;
  const fy = fyOf();

  return {
    asOf: portfolio.asOf,
    returns: {
      since: tracked.since,
      portfolio: portfolioTrackedReturn(tracked.holdings, now),
      holdings: tracked.holdings.map((holding) => trackedReturn(holding, now[`${holding.kind}:${holding.id}`] ?? 0)),
    },
    rebalancing: state.targetSplit ? { target: state.targetSplit, ...drift(portfolio.funds, state.targetSplit, portfolio.monthlySip) } : null,
    fire: state.fire.monthlyExpense > 0 ? { inputs: state.fire, ...fireYear(portfolio.funds, state.sim, state.fire) } : null,
    tax: { fy, bookedLtcg: state.bookedGains[fy] ?? 0, ...taxView(portfolio.funds, portfolio.stocks, state.bookedGains[fy] ?? 0) },
    sipChecks: sipChecks((sips ?? []) as SipRow[], (moves ?? []) as MoveRow[], first?.taken_at ?? null),
  };
}

/** Net worth for one user: last portfolio snapshot plus manual assets minus loans. */
export async function financeNetWorth(userId: string) {
  const state = await loadState(userId);
  const portfolio = await loadPortfolio(userId, state);
  return { asOf: portfolio.asOf, ...netWorth(portfolio.fundsTotal.current + portfolio.stocksTotal.current, state.assets), assets: state.assets };
}

/** Monthly spending by category, the 3-month average and the savings rate for one user. */
export async function financeSpending(userId: string) {
  const state = await loadState(userId);
  const months = Object.keys(state.spending).sort().reverse();
  const last3 = months.slice(0, 3);
  const average = last3.length ? last3.reduce((total, monthKey) => total + monthTotal(state.spending[monthKey]), 0) / last3.length : 0;
  return {
    months: months.map((month) => ({ month, total: monthTotal(state.spending[month]), byCategory: state.spending[month] })),
    averageLast3: average,
    monthlyIncome: state.monthlyIncome || null,
    savingsRate: state.monthlyIncome > 0 && average > 0 ? (state.monthlyIncome - average) / state.monthlyIncome : null,
  };
}

/** Saved simulator scenarios compared at 5, 10 and 20 years and at the end. */
export async function financeScenarios(userId: string) {
  const state = await loadState(userId);
  const portfolio = await loadPortfolio(userId, state);
  const all: Scenario[] = [{ id: "now", name: "Current dials", sim: state.sim, extra: state.sim.extraEquity, saved: "" }, ...state.scenarios];
  return { scenarios: compareScenarios(portfolio.funds, all) };
}

// ---------------------------------------------------------------- Stocks

export async function stocksInsights(userId: string) {
  const { concentration, movers } = await import("@/lib/stockInsights");
  const portfolio = await loadPortfolio(userId);
  return { asOf: portfolio.asOf, invested: portfolio.stocksTotal.invested, current: portfolio.stocksTotal.current, concentration: concentration(portfolio.stocks, portfolio.fundsTotal.current), today: movers(portfolio.stocks) };
}
