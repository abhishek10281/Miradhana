/**
 * Pure calculations behind Insights, Net worth and Spending.
 * No React, no fetch: everything here is unit-tested in scripts/test-insights.ts.
 */
import type { Category, Fund, SimParams } from "./types";
import { simulate } from "./sim";

const DAY = 864e5;

// ---------------------------------------------------------------- XIRR

export interface Flow {
  /** ISO date or Date */
  at: string | Date;
  /** negative = money you put in, positive = money you got back (or value today) */
  amount: number;
}

/**
 * Annualised money-weighted return (XIRR) for dated cash flows.
 * Newton's method with a bisection fallback. Returns null when it can't be
 * worked out (all flows one sign, or no convergence).
 */
export function xirr(flows: Flow[]): number | null {
  const cashFlows = flows
    .map((flow) => ({ time: (typeof flow.at === "string" ? new Date(flow.at) : flow.at).getTime(), amount: flow.amount }))
    .filter((flow) => Number.isFinite(flow.time) && Number.isFinite(flow.amount) && flow.amount !== 0)
    .sort((left, right) => left.time - right.time);
  if (cashFlows.length < 2 || !cashFlows.some((flow) => flow.amount < 0) || !cashFlows.some((flow) => flow.amount > 0)) return null;
  const startTime = cashFlows[0].time;
  const yearsFromStart = cashFlows.map((flow) => (flow.time - startTime) / (365 * DAY));
  const npv = (rate: number) => cashFlows.reduce((total, flow, index) => total + flow.amount / Math.pow(1 + rate, yearsFromStart[index]), 0);
  const dnpv = (rate: number) => cashFlows.reduce((total, flow, index) => total - (yearsFromStart[index] * flow.amount) / Math.pow(1 + rate, yearsFromStart[index] + 1), 0);

  let guess = 0.1;
  for (let iteration = 0; iteration < 100; iteration++) {
    const value = npv(guess);
    const slope = dnpv(guess);
    if (Math.abs(value) < 1e-7) return guess;
    if (!Number.isFinite(slope) || slope === 0) break;
    const next = guess - value / slope;
    if (!Number.isFinite(next) || next <= -0.9999) break;
    if (Math.abs(next - guess) < 1e-10) return next;
    guess = next;
  }
  // bisection on [-0.9999, 100]
  let low = -0.9999;
  let high = 100;
  let valueAtLow = npv(low);
  const valueAtHigh = npv(high);
  if (!Number.isFinite(valueAtLow) || !Number.isFinite(valueAtHigh) || valueAtLow * valueAtHigh > 0) return null;
  for (let step = 0; step < 300; step++) {
    const middle = (low + high) / 2;
    const valueAtMiddle = npv(middle);
    if (Math.abs(valueAtMiddle) < 1e-7 || high - low < 1e-10) return middle;
    if (valueAtLow * valueAtMiddle < 0) high = middle;
    else {
      low = middle;
      valueAtLow = valueAtMiddle;
    }
  }
  return null;
}

/** Shapes returned by /api/finance/returns. */
export interface TrackedHolding {
  kind: "mf" | "stock";
  id: string;
  name: string;
  /** value on the first day Miradhana saw this holding */
  startAt: string;
  startValue: number;
  /** money moved after that day: invest (positive = put in), withdraw/exit (negative = taken out) */
  moves: { at: string; amount: number }[];
}

/** Gain and annualised return (XIRR) of one holding since Miradhana started tracking it. */
export interface TrackedReturn {
  id: string;
  name: string;
  kind: "mf" | "stock";
  since: string;
  days: number;
  startValue: number;
  putIn: number;
  takenOut: number;
  now: number;
  /** now − start value − put in + taken out */
  gain: number;
  /** annualised; null until MIN_XIRR_DAYS of history */
  xirr: number | null;
}

/** Annualising a few weeks of returns gives silly numbers, so wait this long. */
export const MIN_XIRR_DAYS = 90;

/**
 * Returns since Miradhana started tracking: treat the holding's value on the
 * first day as money put in on that day, add every later move, and today's
 * value as money back.
 */
export function trackedReturn(trackedHolding: TrackedHolding, valueNow: number, today = new Date()): TrackedReturn {
  const putIn = trackedHolding.moves.filter((move) => move.amount > 0).reduce((total, move) => total + move.amount, 0);
  const takenOut = -trackedHolding.moves.filter((move) => move.amount < 0).reduce((total, move) => total + move.amount, 0);
  const days = Math.max(0, Math.floor((today.getTime() - new Date(trackedHolding.startAt).getTime()) / DAY));
  const flows: Flow[] = [{ at: trackedHolding.startAt, amount: -trackedHolding.startValue }, ...trackedHolding.moves.map((move) => ({ at: move.at, amount: -move.amount })), { at: today, amount: valueNow }];
  return {
    id: trackedHolding.id,
    name: trackedHolding.name,
    kind: trackedHolding.kind,
    since: trackedHolding.startAt,
    days,
    startValue: trackedHolding.startValue,
    putIn,
    takenOut,
    now: valueNow,
    gain: valueNow - trackedHolding.startValue - putIn + takenOut,
    xirr: days >= MIN_XIRR_DAYS ? xirr(flows) : null,
  };
}

/** Whole-portfolio return since tracking: every holding's flows together. */
export function portfolioTrackedReturn(holdings: TrackedHolding[], valueNow: Record<string, number>, today = new Date()) {
  if (!holdings.length) return null;
  const since = holdings.reduce((accumulated, trackedHolding) => (trackedHolding.startAt < accumulated ? trackedHolding.startAt : accumulated), holdings[0].startAt);
  const flows: Flow[] = [];
  let startValue = 0;
  let putIn = 0;
  let takenOut = 0;
  let now = 0;
  for (const tracked of holdings) {
    flows.push({ at: tracked.startAt, amount: -tracked.startValue });
    startValue += tracked.startValue;
    for (const move of tracked.moves) {
      flows.push({ at: move.at, amount: -move.amount });
      if (move.amount > 0) putIn += move.amount;
      else takenOut -= move.amount;
    }
    now += valueNow[`${tracked.kind}:${tracked.id}`] ?? 0;
  }
  flows.push({ at: today, amount: now });
  const days = Math.floor((today.getTime() - new Date(since).getTime()) / DAY);
  return { since, days, startValue, putIn, takenOut, now, gain: now - startValue - putIn + takenOut, xirr: days >= MIN_XIRR_DAYS ? xirr(flows) : null };
}

// ---------------------------------------------------------------- rebalancing

export type Split = Record<Category, number>;
export const CATS: Category[] = ["Equity", "Debt", "Gold"];

/**
 * Current split (by value today) against a target, and how to send new money
 * so the split moves back towards target without selling anything.
 * `needsAttention` once any type is `band` points or more off (5 unless set in Settings → Alerts).
 */
export function drift(funds: Fund[], target: Split, monthly: number, band = 5) {
  const now: Split = { Equity: 0, Debt: 0, Gold: 0 };
  for (const fund of funds) now[fund.category] += fund.current;
  const total = CATS.reduce((sum, category) => sum + now[category], 0);
  const targetSum = CATS.reduce((sum, category) => sum + (target[category] || 0), 0) || 100;
  const rows = CATS.map((category) => {
    const share = total ? (now[category] / total) * 100 : 0;
    const want = ((target[category] || 0) / targetSum) * 100;
    return { cat: category, value: now[category], share, target: want, drift: share - want };
  });
  const maxDrift = Math.max(...rows.map((row) => Math.abs(row.drift)));
  // Money needed per category to reach target if nothing were sold.
  const gaps = rows.map((row) => ({ cat: row.cat, need: Math.max(0, (row.target / 100) * total - row.value) }));
  // Smallest total top-up that reaches target exactly without selling.
  const topUp = Math.max(0, ...rows.filter((row) => row.target > 0).map((row) => row.value / (row.target / 100) - total));
  const needSum = gaps.reduce((sum, gap) => sum + gap.need, 0);
  // Split this month's SIP money in proportion to the gaps (or to target when on target).
  const direct = CATS.map((category) => {
    const need = gaps.find((gap) => gap.cat === category)!.need;
    const share = needSum > 0 ? need / needSum : (rows.find((row) => row.cat === category)!.target || 0) / 100;
    return { cat: category, amount: Math.round(monthly * share) };
  });
  const monthsToTarget = monthly > 0 ? Math.ceil(topUp / monthly) : null;
  return { total, rows, maxDrift, band, needsAttention: maxDrift >= band, direct, topUp, monthsToTarget };
}

// ---------------------------------------------------------------- FIRE

export interface FireInputs {
  /** monthly spending in today's rupees */
  monthlyExpense: number;
  /** safe withdrawal rate, % per year */
  withdrawalRate: number;
}

/**
 * FI number in today's rupees, and the first year the projection (which starts
 * from the money invested) reaches the FI number grown by inflation.
 */
export function fireYear(funds: Fund[], simParams: SimParams, fireInputs: FireInputs, extra = 0, horizon = 50, stepUpByFund: Record<string, number> = {}) {
  const fiToday = (fireInputs.monthlyExpense * 12) / (Math.max(0.5, fireInputs.withdrawalRate) / 100);
  const sim = simulate(funds, { ...simParams, years: horizon }, extra, stepUpByFund);
  const inflation = simParams.inflation / 100;
  let year: number | null = null;
  for (const point of sim.points) {
    const need = fiToday * Math.pow(1 + inflation, point.year);
    if (point.corpus >= need) {
      year = point.year;
      break;
    }
  }
  const now = sim.points[0]?.corpus ?? 0;
  return { fiToday, year, progress: fiToday ? Math.min(1, now / fiToday) : 0, points: sim.points.map((point) => ({ year: point.year, corpus: point.corpus, need: fiToday * Math.pow(1 + inflation, point.year) })) };
}

// ---------------------------------------------------------------- tax (India)

/**
 * Equity capital gains rules for FY 2026-27 (unchanged by Budget 2026):
 * long-term after 12 months, 12.5% above ₹1.25 lakh of long-term gains a year;
 * short-term at 20%. Check again after each Union Budget.
 */
export const TAX = { fy: "2026-27", ltcgExemption: 125000, ltcgRate: 12.5, stcgRate: 20, longTermMonths: 12, elssLockYears: 3 };

/** Indian financial year label for a date, e.g. 2026-27. */
export const fyOf = (date = new Date()) => {
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
};

/** True for ELSS (tax-saver) funds, judged by the fund name. */
export const isElss = (name: string) => /\b(elss|tax ?saver|tax ?saving|long term equity)\b/i.test(name);

/** Tax view for the current financial year: ELSS funds, unrealised equity gains and tax-free long-term gains left. */
export function taxView(funds: Fund[], stocks: { invested: number; current: number }[], bookedLtcg: number) {
  const equity = funds.filter((fund) => fund.category === "Equity");
  const unrealisedFunds = equity.reduce((total, fund) => total + (fund.current - fund.invested), 0);
  const unrealisedStocks = stocks.reduce((total, stock) => total + (stock.current - stock.invested), 0);
  const room = Math.max(0, TAX.ltcgExemption - Math.max(0, bookedLtcg));
  return {
    elss: equity.filter((fund) => isElss(fund.name)),
    unrealisedFunds,
    unrealisedStocks,
    unrealised: unrealisedFunds + unrealisedStocks,
    room,
    /** tax if every unrealised gain were long-term and booked today, after the remaining exemption */
    taxIfBookedAllLong: Math.max(0, unrealisedFunds + unrealisedStocks - room) * (TAX.ltcgRate / 100),
  };
}

// ---------------------------------------------------------------- SIP checks

export interface SipRow {
  fund_id: string;
  fund: string | null;
  amount: number;
  status: string;
}
/** A money-in or money-out entry from the `investments` table. */
export interface MoveRow {
  at: string;
  kind: string;
  instrument_id: string;
  type: string;
  amount: number;
}

const SIP_GAP_DAYS = 35;

/** Active SIPs with no instalment seen for more than 35 days (only once tracking is old enough to tell). */
export function sipChecks(sips: SipRow[], moves: MoveRow[], trackingSince: string | null, today = new Date()) {
  const tracked = trackingSince ? Math.floor((today.getTime() - new Date(trackingSince).getTime()) / DAY) : 0;
  const ready = tracked > SIP_GAP_DAYS;
  const lastInvest = new Map<string, string>();
  for (const moveRow of moves) {
    if (moveRow.kind !== "mf" || moveRow.type !== "invest") continue;
    const previous = lastInvest.get(moveRow.instrument_id);
    if (!previous || moveRow.at > previous) lastInvest.set(moveRow.instrument_id, moveRow.at);
  }
  const active = sips.filter((sip) => sip.status === "active" && sip.amount > 0);
  const missing = ready
    ? active
        .map((sipRow) => {
          const last = lastInvest.get(sipRow.fund_id) ?? null;
          const gap = last ? Math.floor((today.getTime() - new Date(last).getTime()) / DAY) : tracked;
          return { fund_id: sipRow.fund_id, fund: sipRow.fund ?? sipRow.fund_id, amount: sipRow.amount, last, gap };
        })
        .filter((check) => check.gap > SIP_GAP_DAYS)
        .sort((left, right) => right.gap - left.gap)
    : [];
  const readyOn = trackingSince ? new Date(new Date(trackingSince).getTime() + (SIP_GAP_DAYS + 1) * DAY) : null;
  return { ready, readyOn, active: active.length, missing };
}

// ---------------------------------------------------------------- net worth

export type AssetKind = "EPF" | "PPF" | "NPS" | "Bank" | "FD" | "Gold" | "Property" | "Other" | "Loan";
/** Something owned or owed outside Kite: EPF, PPF, bank, gold, property, or a loan. */
export interface Asset {
  id: string;
  kind: AssetKind;
  label: string;
  value: number;
  updated: string;
}
export const ASSET_KINDS: AssetKind[] = ["EPF", "PPF", "NPS", "Bank", "FD", "Gold", "Property", "Other", "Loan"];

/** Net worth: portfolio value plus manual assets minus loans, with totals by kind. */
export function netWorth(portfolio: number, assets: Asset[]) {
  const owned = assets.filter((asset) => asset.kind !== "Loan").reduce((total, asset) => total + Math.max(0, asset.value), 0);
  const owed = assets.filter((asset) => asset.kind === "Loan").reduce((total, asset) => total + Math.max(0, asset.value), 0);
  return { portfolio, owned, owed, total: portfolio + owned - owed };
}

// ---------------------------------------------------------------- spending

export const SPEND_CATS = ["Food", "Groceries", "Shopping", "Travel", "Bills", "Rent", "Health", "Fun", "Fuel", "Education", "Other"] as const;
/** Spending categories used by statement import. */
export type SpendCat = (typeof SPEND_CATS)[number];
const RULES: [SpendCat, RegExp][] = [
  ["Food", /swiggy|zomato|restaurant|cafe|coffee|starbucks|dominos|pizza|mcdonald|kfc|eatery|bakery|food/i],
  ["Groceries", /bigbasket|blinkit|zepto|instamart|dmart|grocery|supermarket|more retail|nature'?s basket|jiomart/i],
  ["Shopping", /amazon|flipkart|myntra|ajio|nykaa|meesho|decathlon|ikea|croma|reliance digital|tata cliq|store/i],
  ["Travel", /uber|ola|rapido|irctc|makemytrip|goibibo|indigo|air ?india|vistara|akasa|cleartrip|redbus|hotel|airbnb|metro/i],
  ["Bills", /airtel|jio|vodafone|vi |bescom|electricity|broadband|act fibernet|gas|water|recharge|bill ?pay|insurance|lic/i],
  ["Rent", /\brent\b|\brental\b|nobroker|housing\.com/i],
  ["Health", /pharm|apollo|medplus|1mg|netmeds|hospital|clinic|diagnostic|practo|cult\.?fit|gym/i],
  ["Fun", /netflix|prime video|hotstar|spotify|youtube|bookmyshow|pvr|inox|steam|playstation|apple\.com/i],
  ["Fuel", /petrol|fuel|hpcl|bpcl|indian oil|iocl|shell/i],
  ["Education", /udemy|coursera|byju|unacademy|course|tuition|school|college/i],
];
/** Spending category for a statement line, from keyword rules on its description. */
export const categorise = (desc: string): SpendCat => RULES.find(([, pattern]) => pattern.test(desc))?.[0] ?? "Other";

/** Minimal CSV parser: quotes, commas inside quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let position = 0; position < text.length; position++) {
    const character = text[position];
    if (inQuotes) {
      if (character === '"' && text[position + 1] === '"') {
        cell += '"';
        position++;
      } else if (character === '"') inQuotes = false;
      else cell += character;
    } else if (character === '"') inQuotes = true;
    else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[position + 1] === "\n") position++;
      row.push(cell);
      if (row.some((field) => field.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  row.push(cell);
  if (row.some((field) => field.trim())) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const fullYear = (year: string) => (year.length === 2 ? `20${year}` : year);
const isoDate = (year: string, month: number, day: number) => (month >= 1 && month <= 12 && day >= 1 && day <= 31 ? `${fullYear(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : null);

/**
 * Statement date → "YYYY-MM-DD". Reads "2026-12-05", "05/12/2026", "05-12-26",
 * "05 Dec 2026", "Dec 5, 2026" (Indian day-first order) and Excel serial
 * day numbers (45000-style) that spreadsheet exports use.
 */
export function dateOf(raw: string): string | null {
  const trimmed = raw.trim();
  let match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) return isoDate(match[1], Number(match[2]), Number(match[3]));
  match = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (match) return isoDate(match[3], Number(match[2]), Number(match[1]));
  match = trimmed.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{2,4})/);
  if (match && MONTHS[match[2].toLowerCase()]) return isoDate(match[3], MONTHS[match[2].toLowerCase()], Number(match[1]));
  match = trimmed.match(/^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})/);
  if (match && MONTHS[match[1].toLowerCase()]) return isoDate(match[3], MONTHS[match[1].toLowerCase()], Number(match[2]));
  // Excel stores dates as days since 30 Dec 1899; 30000–80000 covers 1982–2119.
  if (/^\d{5}(\.\d+)?$/.test(trimmed) && Number(trimmed) > 30000 && Number(trimmed) < 80000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(trimmed)) * DAY);
    return date.toISOString().slice(0, 10);
  }
  return null;
}

/** "2026-12-05", "05/12/2026", "05-12-26", "05 Dec 2026", "Dec 5, 2026" → "2026-12" (Indian day-first order). */
export function monthOf(raw: string): string | null {
  return dateOf(raw)?.slice(0, 7) ?? null;
}

/** Rupee amount from a statement cell: "₹1,250.00", "1250 Dr", "(300)", "Rs. 99". NaN when unreadable; Dr and brackets make it negative. */
export const parseAmount = (text: string) => {
  const cleaned = text.replace(/[₹,\s]|INR|Rs\.?/gi, "");
  const neg = /^\(.*\)$/.test(cleaned) || /dr$/i.test(cleaned);
  const float = parseFloat(cleaned.replace(/[()]|cr$|dr$/gi, ""));
  return Number.isFinite(float) ? (neg ? -float : float) : NaN;
};

/** Where a statement keeps each field; -1 when the column isn't there. */
export interface StatementColumns {
  headerIndex: number;
  date: number;
  description: number;
  debit: number;
  credit: number;
  amount: number;
  type: number;
  balance: number;
}

/**
 * Finds the header row of a bank or card statement and its columns: date,
 * description, a Debit/Credit (Withdrawal/Deposit) pair or one Amount column
 * with an optional Dr/Cr type column, and a running balance. Null when there's
 * no row with both a date and an amount-like column.
 */
export function statementColumns(rows: string[][]): StatementColumns | null {
  const headerIndex = rows.findIndex((row) => row.some((cell) => /date/i.test(cell)) && row.some((cell) => /amount|debit|withdrawal/i.test(cell)));
  if (headerIndex < 0) return null;
  const header = rows[headerIndex].map((cell) => cell.trim().toLowerCase());
  return {
    headerIndex,
    date: header.findIndex((column) => /date/.test(column)),
    description: header.findIndex((column) => /desc|narration|details|particular|merchant|remark|transaction/.test(column) && !/date|amount|ref|no\.|number/.test(column)),
    debit: header.findIndex((column) => /^debit|withdrawal|^dr\b/.test(column)),
    credit: header.findIndex((column) => /^credit|deposit|^cr\b/.test(column)),
    amount: header.findIndex((column) => /amount/.test(column) && !/withdrawal|deposit|debit|credit/.test(column)),
    type: header.findIndex((column) => /^(type|dr\/cr|cr\/dr|debit\/credit)$/.test(column)),
    balance: header.findIndex((column) => /balance/.test(column)),
  };
}

/** Spending per month ("YYYY-MM") per category, in rupees. */
export type MonthlySpend = Record<string, Partial<Record<SpendCat, number>>>;


/** Total spending in one month across all categories. */
export const monthTotal = (month: Partial<Record<SpendCat, number>>) => Object.values(month).reduce((total, value) => total + (value ?? 0), 0);

// ---------------------------------------------------------------- scenarios

export interface Scenario {
  id: string;
  name: string;
  sim: SimParams;
  extra: number;
  saved: string;
}

/** Run each saved scenario and read the corpus at the given years and at the end. */
export function compareScenarios(funds: Fund[], scenarios: Scenario[], at: number[] = [5, 10, 20]) {
  return scenarios.map((scenario) => {
    const simResult = simulate(funds, scenario.sim, scenario.extra);
    const pick = (year: number) => simResult.points.find((point) => point.year === year)?.corpus ?? null;
    const last = simResult.points[simResult.points.length - 1];
    return { id: scenario.id, name: scenario.name, values: at.map(pick), end: last?.corpus ?? 0, endYear: last?.year ?? 0, invested: last?.invested ?? 0 };
  });
}
