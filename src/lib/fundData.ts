/**
 * Public fund data from mfapi.in (free, no key): reading its answers, matching
 * a fund to its AMFI scheme code, NAV history for a chart, trailing returns
 * and a fund's XIRR from the first saved purchase. Pure; tested in
 * scripts/test-fund-data.ts with answers built in the test.
 *
 * mfapi.in shapes, from its documentation (https://www.mfapi.in/docs/):
 * - GET /mf/search?q=  →  [{ schemeCode, schemeName }]
 * - GET /mf/{code} and /mf/{code}/latest  →  { meta: { fund_house,
 *   scheme_type, scheme_category, scheme_code, scheme_name, isin_growth,
 *   isin_div_reinvestment }, data: [{ date: "DD-MM-YYYY", nav: "892.45600" }],
 *   status: "SUCCESS" }
 * Everything is read defensively: unknown fields are ignored, bad rows dropped.
 */
import { buildLots, type PlanningOrder } from "./planning";
import { xirr } from "./insights";
import { parseISO, todayISO } from "./format";

const DAY = 864e5;

/** One day's NAV. */
export interface NavPoint {
  /** YYYY-MM-DD */
  date: string;
  nav: number;
}

/** What mfapi.in says about a scheme. */
export interface SchemeMeta {
  schemeCode: number;
  schemeName: string;
  fundHouse: string | null;
  category: string | null;
  isinGrowth: string | null;
  isinReinvestment: string | null;
}

/** A fund's scheme on mfapi.in, as saved in the synced setting `fundSchemeCodes`. */
export interface FundScheme {
  code: number;
  name: string;
  /** matched automatically by ISIN, or picked by the person from a name search */
  by: "isin" | "picked";
}

/** A scheme found by name. */
export interface SchemeCandidate {
  schemeCode: number;
  schemeName: string;
}

/** "26-10-2024" (mfapi.in's date format) as "2024-10-26"; null when it isn't a real date. */
export function parseMfapiDate(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const match = text.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return todayISO(parseISO(iso)) === iso ? iso : null;
}

const textOrNull = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** The scheme facts in an answer's `meta`, or null when it has no scheme code. */
export function parseSchemeMeta(meta: unknown): SchemeMeta | null {
  if (!meta || typeof meta !== "object") return null;
  const fields = meta as Record<string, unknown>;
  const schemeCode = Number(fields.scheme_code);
  if (!Number.isInteger(schemeCode) || schemeCode <= 0) return null;
  return {
    schemeCode,
    schemeName: textOrNull(fields.scheme_name) ?? String(schemeCode),
    fundHouse: textOrNull(fields.fund_house),
    category: textOrNull(fields.scheme_category),
    isinGrowth: textOrNull(fields.isin_growth)?.toUpperCase() ?? null,
    isinReinvestment: textOrNull(fields.isin_div_reinvestment)?.toUpperCase() ?? null,
  };
}

/**
 * A scheme's NAV history from GET /mf/{code}: its meta and every valid day,
 * oldest first (mfapi.in lists newest first; one value per date is kept).
 * Null when the answer isn't a scheme.
 */
export function parseSchemeHistory(body: unknown): { meta: SchemeMeta; navs: NavPoint[] } | null {
  if (!body || typeof body !== "object") return null;
  const answer = body as Record<string, unknown>;
  const meta = parseSchemeMeta(answer.meta);
  if (!meta || !Array.isArray(answer.data)) return null;
  const byDate = new Map<string, number>();
  for (const row of answer.data) {
    if (!row || typeof row !== "object") continue;
    const date = parseMfapiDate((row as Record<string, unknown>).date);
    const nav = Number((row as Record<string, unknown>).nav);
    if (date && Number.isFinite(nav) && nav > 0 && !byDate.has(date)) byDate.set(date, nav);
  }
  const navs = [...byDate.entries()].map(([date, nav]) => ({ date, nav })).sort((left, right) => left.date.localeCompare(right.date));
  return { meta, navs };
}

/** Schemes from GET /mf/search, at most `limit`. */
export function parseSearchResults(body: unknown, limit = 50): SchemeCandidate[] {
  if (!Array.isArray(body)) return [];
  const candidates: SchemeCandidate[] = [];
  for (const row of body) {
    if (!row || typeof row !== "object") continue;
    const schemeCode = Number((row as Record<string, unknown>).schemeCode);
    const schemeName = textOrNull((row as Record<string, unknown>).schemeName);
    if (Number.isInteger(schemeCode) && schemeCode > 0 && schemeName) candidates.push({ schemeCode, schemeName });
    if (candidates.length >= limit) break;
  }
  return candidates;
}

/** True when a scheme's growth or reinvestment ISIN is this fund's ISIN (as Kite gives it). */
export const schemeMatchesIsin = (meta: SchemeMeta, isin: string) => {
  const wanted = isin.trim().toUpperCase();
  return Boolean(wanted) && (meta.isinGrowth === wanted || meta.isinReinvestment === wanted);
};

/** True for an Indian mutual fund ISIN (INF + 9 characters), which Kite uses as the fund id. */
export const looksLikeIsin = (text: string) => /^INF[A-Z0-9]{9}$/i.test(text.trim());

/**
 * What to search mfapi.in for, from a fund name as Kite gives it: the name
 * before " - Direct Plan ...", without words that every scheme shares.
 */
export function searchQueryFor(fundName: string): string {
  const base = fundName.split(/\s+-\s+/)[0];
  return base
    .replace(/\b(fund|plan|option|growth|direct|regular|the)\b/gi, " ")
    .replace(/[^a-z0-9&]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/**
 * Candidates in the order worth checking first: Direct and Growth schemes
 * before others (Kite's funds on Coin are Direct), then by how many of the
 * fund's name words they share.
 */
export function rankCandidates(candidates: SchemeCandidate[], fundName: string): SchemeCandidate[] {
  const words = new Set(searchQueryFor(fundName).toLowerCase().split(" ").filter(Boolean));
  const direct = /direct/i.test(fundName) || !/regular/i.test(fundName);
  const score = (candidate: SchemeCandidate) => {
    const name = candidate.schemeName.toLowerCase();
    const shared = [...words].filter((word) => name.includes(word)).length;
    return shared * 4 + (direct === /direct/.test(name) ? 2 : 0) + (/growth/.test(name) ? 1 : 0) - (/idcw|dividend|bonus/.test(name) ? 1 : 0);
  };
  return [...candidates].sort((left, right) => score(right) - score(left));
}

// ---------------------------------------------------------------- returns

/** The NAV on `date`, or on the last day before it with one (markets close at weekends); null before the first NAV. */
export function navOnOrBefore(navs: NavPoint[], date: string): NavPoint | null {
  let low = 0;
  let high = navs.length - 1;
  let found: NavPoint | null = null;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (navs[middle].date <= date) {
      found = navs[middle];
      low = middle + 1;
    } else high = middle - 1;
  }
  return found;
}

/** A trailing return: per year (compounded for periods over a year), from which day's NAV. */
export interface TrailingReturn {
  years: number;
  /** percent a year; null when the history is shorter than the period */
  percent: number | null;
  from: string | null;
}

/**
 * Trailing returns over 1, 3 and 5 years to the latest NAV, per year
 * (compounded; the 1-year figure is the plain change). A period longer than
 * the history has no figure.
 */
export function trailingReturns(navs: NavPoint[], periods = [1, 3, 5]): TrailingReturn[] {
  const latest = navs.at(-1);
  return periods.map((years) => {
    if (!latest) return { years, percent: null, from: null };
    const end = parseISO(latest.date);
    const startDate = todayISO(new Date(end.getFullYear() - years, end.getMonth(), end.getDate()));
    // A start more than a week before the first NAV means the fund is younger than the period.
    if (!navs.length || navs[0].date > todayISO(new Date(parseISO(startDate).getTime() + 7 * DAY))) return { years, percent: null, from: null };
    const start = navOnOrBefore(navs, startDate) ?? navs[0];
    const growth = latest.nav / start.nav;
    return { years, percent: (Math.pow(growth, 1 / years) - 1) * 100, from: start.date };
  });
}

/** Chart ranges. */
export type NavRange = "1Y" | "3Y" | "5Y" | "MAX";
/** The ranges offered, with their length in years (null for everything). */
export const NAV_RANGES: { id: NavRange; years: number | null }[] = [
  { id: "1Y", years: 1 },
  { id: "3Y", years: 3 },
  { id: "5Y", years: 5 },
  { id: "MAX", years: null },
];

/**
 * The NAV points for a chart range ending at the latest NAV, thinned to at
 * most `maxPoints` (evenly, always keeping the first and last day).
 */
export function navSeries(navs: NavPoint[], range: NavRange, maxPoints = 260): NavPoint[] {
  const latest = navs.at(-1);
  if (!latest) return [];
  const years = NAV_RANGES.find((option) => option.id === range)?.years ?? null;
  const end = parseISO(latest.date);
  const from = years == null ? "" : todayISO(new Date(end.getFullYear() - years, end.getMonth(), end.getDate()));
  const inRange = navs.filter((point) => point.date >= from);
  if (inRange.length <= maxPoints) return inRange;
  const step = (inRange.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, index) => inRange[Math.round(index * step)]);
}

/** A fund's XIRR from its first saved purchase, or why it can't be worked out. */
export interface DayOneReturn {
  /** a fraction a year (0.12 = 12%), or null */
  xirr: number | null;
  /** first saved purchase (YYYY-MM-DD) */
  since: string | null;
  /** money put in and taken out across the saved orders */
  putIn: number;
  takenOut: number;
  /** why there's no figure: no orders, units bought before the saved orders, or too short a time */
  reason: "no-orders" | "unknown-units" | "too-short" | null;
}

/** Days of history needed before an XIRR means much. */
const MIN_DAYS = 90;

/**
 * XIRR from day one for one fund: every saved buy as money in, every sale as
 * money out, and today's value as the last flow. Only when the saved orders
 * explain every unit held (otherwise some purchases are missing and the
 * figure would be wrong), and after 90 days.
 */
export function dayOneReturn(orders: PlanningOrder[], fund: { id: string; units: number; current: number }, today = new Date()): DayOneReturn {
  const own = orders.filter((order) => order.fund_id === fund.id && (!order.status || /COMPLETE/i.test(order.status)) && order.amount > 0);
  const buys = own.filter((order) => order.transaction_type === "BUY");
  const putIn = buys.reduce((total, order) => total + order.amount, 0);
  const takenOut = own.filter((order) => order.transaction_type === "SELL").reduce((total, order) => total + order.amount, 0);
  if (!buys.length) return { xirr: null, since: null, putIn, takenOut, reason: "no-orders" };
  const since = buys.map((order) => order.traded_on.slice(0, 10)).sort()[0];
  const lots = buildLots(own, { [fund.id]: fund.units })[fund.id];
  if (lots && lots.unknownUnits > fund.units * 0.001) return { xirr: null, since, putIn, takenOut, reason: "unknown-units" };
  if ((today.getTime() - parseISO(since).getTime()) / DAY < MIN_DAYS) return { xirr: null, since, putIn, takenOut, reason: "too-short" };
  const flows = [...own.map((order) => ({ at: order.traded_on.slice(0, 10), amount: order.transaction_type === "BUY" ? -order.amount : order.amount })), { at: todayISO(today), amount: fund.current }];
  return { xirr: xirr(flows), since, putIn, takenOut, reason: null };
}
