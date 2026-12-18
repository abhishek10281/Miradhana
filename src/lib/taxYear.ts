/**
 * Tax: this financial year's realised gains from what Miradhana
 * already has (mutual fund orders and the stock tradebook), sorted by how
 * each is taxed, for the estimate in incomeTax.ts. Pure; tested in
 * scripts/test-income-tax.ts.
 */
import type { PlanningOrder } from "./planning";
import type { CapitalGains } from "./incomeTax";

/** Fund type as Kite reports it. */
export type FundCategory = "Equity" | "Debt" | "Gold" | string;

/** One redemption (or switch out) this year, matched to the units it sold. */
interface FundSale {
  fundId: string;
  fund: string;
  soldOn: string;
  units: number;
  proceeds: number;
  cost: number;
  gain: number;
  /** how this sale's gain is taxed; a sale whose units span both may be split across two buckets */
  buckets: Partial<Record<keyof CapitalGains, number>>;
  /** units sold that no purchase in the saved orders explains (older history not imported) */
  unmatchedUnits: number;
}

/** This year's fund gains by tax bucket, with each sale. */
export interface FundGains {
  gains: CapitalGains;
  sales: FundSale[];
  unmatchedUnits: number;
  /** funds sold this year whose type Kite no longer reports (sold in full); treated as equity */
  assumedEquity: string[];
}

/** Debt funds bought from this date have every gain taxed at the slab rate. */
const DEBT_SLAB_FROM = "2023-04-01";
/** Unit amounts below this are rounding noise. */
const UNIT_EPSILON = 1e-6;

/** First and last day of a financial year like "2026-27". */
function fyBounds(fy: string): { start: string; end: string } {
  const startYear = Number(fy.slice(0, 4));
  return { start: `${startYear}-04-01`, end: `${startYear + 1}-03-31` };
}

/** True when `soldOn` is more than `months` months after `boughtOn` (both "YYYY-MM-DD"). */
export function heldMoreThan(boughtOn: string, soldOn: string, months: number): boolean {
  const bought = new Date(`${boughtOn}T00:00:00Z`);
  const threshold = new Date(Date.UTC(bought.getUTCFullYear(), bought.getUTCMonth() + months, bought.getUTCDate()));
  return new Date(`${soldOn}T00:00:00Z`) > threshold;
}

/** Which tax bucket a gain falls in, from the fund type, purchase date and sale date. */
export function fundGainBucket(category: FundCategory, boughtOn: string, soldOn: string): keyof CapitalGains {
  if (category === "Debt") {
    if (boughtOn >= DEBT_SLAB_FROM) return "atSlabRate";
    return heldMoreThan(boughtOn, soldOn, 24) ? "otherLongTerm" : "atSlabRate";
  }
  if (category === "Equity") return heldMoreThan(boughtOn, soldOn, 12) ? "equityLongTerm" : "equityShortTerm";
  // Gold, international and other non-equity funds.
  return heldMoreThan(boughtOn, soldOn, 24) ? "otherLongTerm" : "atSlabRate";
}

const isComplete = (order: PlanningOrder) => !order.status || /COMPLETE/i.test(order.status);

/**
 * Realised fund gains in financial year `fy`: every fund's orders are walked
 * in date order, purchases become lots, and each sale takes the oldest units
 * first (first in, first out), as the tax rules require. Cost is the purchase
 * amount in proportion to the units taken.
 */
export function realisedFundGains(orders: PlanningOrder[], categoryById: Record<string, FundCategory>, fy: string): FundGains {
  const { start, end } = fyBounds(fy);
  const gains: CapitalGains = { equityShortTerm: 0, equityLongTerm: 0, otherLongTerm: 0, atSlabRate: 0, intraday: 0 };
  const sales: FundSale[] = [];
  const assumedEquity = new Set<string>();
  const byFund = new Map<string, PlanningOrder[]>();
  for (const order of orders) {
    if (!order.fund_id || !isComplete(order) || !(order.units && order.units > 0)) continue;
    byFund.set(order.fund_id, [...(byFund.get(order.fund_id) ?? []), order]);
  }

  for (const [fundId, fundOrders] of byFund) {
    const sorted = [...fundOrders].sort((first, second) => first.traded_on.localeCompare(second.traded_on) || (first.transaction_type === second.transaction_type ? 0 : first.transaction_type === "BUY" ? -1 : 1));
    const lots: { date: string; units: number; cost: number }[] = [];
    for (const order of sorted) {
      const date = order.traded_on.slice(0, 10);
      if (order.transaction_type === "BUY") {
        lots.push({ date, units: order.units!, cost: order.amount });
        continue;
      }
      let unitsLeft = order.units!;
      let cost = 0;
      const buckets: Partial<Record<keyof CapitalGains, number>> = {};
      const category = categoryById[fundId] ?? "Equity";
      const inYear = date >= start && date <= end;
      if (inYear && !categoryById[fundId]) assumedEquity.add(order.fund ?? fundId);
      const pricePerUnit = order.amount / order.units!;
      while (unitsLeft > UNIT_EPSILON && lots.length) {
        const oldest = lots[0];
        const taken = Math.min(oldest.units, unitsLeft);
        const takenCost = (oldest.cost * taken) / oldest.units;
        const bucket = fundGainBucket(category, oldest.date, date);
        buckets[bucket] = (buckets[bucket] ?? 0) + taken * pricePerUnit - takenCost;
        cost += takenCost;
        oldest.cost -= takenCost;
        oldest.units -= taken;
        unitsLeft -= taken;
        if (oldest.units <= UNIT_EPSILON) lots.shift();
      }
      if (!inYear) continue;
      const matchedProceeds = (order.units! - Math.max(0, unitsLeft)) * pricePerUnit;
      for (const [bucket, amount] of Object.entries(buckets) as [keyof CapitalGains, number][]) gains[bucket] += amount;
      sales.push({
        fundId,
        fund: order.fund ?? fundId,
        soldOn: date,
        units: order.units!,
        proceeds: order.amount,
        cost,
        gain: matchedProceeds - cost,
        buckets,
        unmatchedUnits: unitsLeft > UNIT_EPSILON ? unitsLeft : 0,
      });
    }
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  for (const key of Object.keys(gains) as (keyof CapitalGains)[]) gains[key] = round(gains[key]);
  return { gains, sales: sales.sort((first, second) => first.soldOn.localeCompare(second.soldOn)), unmatchedUnits: sales.reduce((total, sale) => total + sale.unmatchedUnits, 0), assumedEquity: [...assumedEquity] };
}

/** Adds stock gains (short-term, long-term, intraday) to fund gains. Stocks and equity ETFs count as equity. */
export function combineGains(funds: CapitalGains, stocks: { shortTerm: number; longTerm: number; intraday: number }): CapitalGains {
  return {
    equityShortTerm: funds.equityShortTerm + stocks.shortTerm,
    equityLongTerm: funds.equityLongTerm + stocks.longTerm,
    otherLongTerm: funds.otherLongTerm,
    atSlabRate: funds.atSlabRate,
    intraday: funds.intraday + stocks.intraday,
  };
}
