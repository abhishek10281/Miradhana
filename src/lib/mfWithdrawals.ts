/**
 * Withdrawal and transfer plans (SWP and STP) for mutual funds, and the
 * redemptions and switches recorded from Zerodha Coin. Pure; tested in
 * scripts/test-mf-withdrawals.ts.
 *
 * - Plans: next instalment dates, how many months a fund lasts (starting from
 *   the money put in, never market value), and for every instalment which
 *   units it would sell (oldest first), whether any are still in the ELSS
 *   lock-in, and the gains it books for tax.
 * - Recording: checking rows sent from Coin (or typed in, or pasted as a
 *   table), keeping only new or changed ones, and tying them to plans.
 */
import { debitDate, type FundLots } from "./planning";
import { TAX, fyOf } from "./insights";
import { parseISO, todayISO } from "./format";

// ---------------------------------------------------------------- types

/** SWP takes money out of a fund; STP moves it to another fund. */
export type PlanKind = "swp" | "stp";
/** A plan runs or waits. */
type PlanStatus = "active" | "paused";

/** A monthly withdrawal (SWP) or transfer (STP) plan, as stored in `mf_plans`. */
export interface MfPlan {
  id: string;
  kind: PlanKind;
  from_fund_id: string;
  from_fund: string | null;
  /** STP only */
  to_fund_id: string | null;
  to_fund: string | null;
  /** rupees a month; null when the plan is set in units */
  amount: number | null;
  /** units a month (SWP only); null when the plan is set in rupees */
  units: number | null;
  /** day of the month it runs; days past a month's end fall on its last day */
  day_of_month: number;
  /** YYYY-MM-DD */
  starts_on: string;
  /** YYYY-MM-DD, or null for no end */
  ends_on: string | null;
  status: PlanStatus;
}

/** What a recorded order did: money out (SWP or one-off), or one leg of a switch (STP). */
export type TransactionKind = "redemption" | "switch_out" | "switch_in";
/** Where a recorded transaction came from. */
export type TransactionSource = "coin" | "manual" | "paste";

/** A redemption or switch leg as stored in `mf_plan_transactions`. */
export interface PlanTransaction {
  order_id: string;
  kind: TransactionKind;
  /** YYYY-MM-DD */
  traded_on: string;
  fund_id: string | null;
  fund: string;
  amount: number;
  units: number | null;
  nav: number | null;
  plan_id: string | null;
  source: TransactionSource;
}

/** The fund facts the plan tools need (a subset of `Fund`). */
export interface PlanFund {
  id: string;
  name: string;
  category: string;
  units: number;
  invested: number;
  current: number;
}

// ---------------------------------------------------------------- dates

/** Same calendar date `years` later, as YYYY-MM-DD. */
const addYears = (iso: string, years: number) => {
  const date = parseISO(iso);
  return todayISO(new Date(date.getFullYear() + years, date.getMonth(), date.getDate()));
};
/** Same calendar date `months` later, as YYYY-MM-DD. */
const addMonths = (iso: string, months: number) => {
  const date = parseISO(iso);
  return todayISO(new Date(date.getFullYear(), date.getMonth() + months, date.getDate()));
};
/** True for a real calendar date written as YYYY-MM-DD. */
const isIsoDate = (text: unknown): text is string => typeof text === "string" && /^\d{4}-\d{2}-\d{2}$/.test(text) && todayISO(parseISO(text)) === text;

/**
 * The plan's next `count` instalment dates (YYYY-MM-DD) on or after today,
 * not before it starts and not after it ends. A paused plan has none.
 */
export function upcomingInstalments(plan: Pick<MfPlan, "day_of_month" | "starts_on" | "ends_on" | "status">, today = new Date(), count = 6): string[] {
  if (plan.status !== "active" || count <= 0) return [];
  const todayKey = todayISO(today);
  const firstDay = plan.starts_on > todayKey ? plan.starts_on : todayKey;
  const first = parseISO(firstDay);
  const dates: string[] = [];
  // Look at most 50 years ahead, so a bad end date can't loop for ever.
  for (let monthOffset = 0; dates.length < count && monthOffset < 600; monthOffset++) {
    const date = todayISO(debitDate(plan.day_of_month, first.getFullYear(), first.getMonth() + monthOffset));
    if (date < firstDay) continue;
    if (plan.ends_on && date > plan.ends_on) break;
    dates.push(date);
  }
  return dates;
}

// ---------------------------------------------------------------- how long a fund lasts

/** Longest stretch worked out, in months (100 years). */
const MONTHS_CAP = 1200;

/** How long a fund lasts at a plan's monthly amount: months, or null when it outlasts 100 years. */
export interface FundRunway {
  /** instalments paid in full before the money runs out, or null when it lasts beyond 100 years */
  months: number | null;
  /** what it started from: money put in (rupees) or units held */
  basis: "invested" | "units";
}

/**
 * Months a fund keeps paying a monthly withdrawal, starting from the money put
 * in (not today's value: "we can only control what we invest") and growing at
 * `annualReturnPercent` a year, compounded monthly. Withdrawals come out at
 * the end of each month.
 */
export function monthsFundLasts(invested: number, monthlyAmount: number, annualReturnPercent: number): FundRunway {
  if (!(monthlyAmount > 0)) return { months: null, basis: "invested" };
  const monthlyRate = Math.pow(1 + annualReturnPercent / 100, 1 / 12) - 1;
  let balance = Math.max(0, invested);
  for (let month = 0; month < MONTHS_CAP; month++) {
    balance *= 1 + monthlyRate;
    if (balance + 1e-6 < monthlyAmount) return { months: month, basis: "invested" };
    balance -= monthlyAmount;
  }
  return { months: null, basis: "invested" };
}

/** Months a units-based SWP runs on the units held today (no growth: a unit is a unit). */
export function monthsUnitsLast(unitsHeld: number, unitsPerMonth: number): FundRunway {
  if (!(unitsPerMonth > 0)) return { months: null, basis: "units" };
  const months = Math.floor((Math.max(0, unitsHeld) + 1e-9) / unitsPerMonth);
  return { months: months > MONTHS_CAP ? null : months, basis: "units" };
}

// ---------------------------------------------------------------- instalments: lock-in and tax

/** One upcoming instalment: units it sells, whether they are free, and the gains it books. */
export interface InstalmentCheck {
  /** YYYY-MM-DD */
  date: string;
  /** financial year it falls in, e.g. 2026-27 */
  fy: string;
  /** units this instalment sells (amount ÷ today's NAV for rupee plans) */
  unitsNeeded: number;
  /** units free to sell on that day before it runs (after earlier instalments) */
  unlockedBefore: number;
  /** units it would need that are still in the ELSS lock-in on that day */
  lockedNeeded: number;
  /** units it would need whose purchase date isn't known and may still be locked */
  maybeLockedNeeded: number;
  /** units it needs beyond everything held */
  missingUnits: number;
  /** gains booked, at today's NAV: held over the long-term period, or not (or not known) */
  longTermGain: number;
  shortTermGain: number;
}

/** A plan's upcoming instalments checked against the fund's purchase lots. */
export interface PlanSchedule {
  elss: boolean;
  nav: number;
  /** units free to sell today */
  unlockedToday: number;
  /** ELSS units still locked today (known dates), and those with no known date that may be */
  lockedToday: number;
  maybeLockedToday: number;
  instalments: InstalmentCheck[];
  /** the first instalment that would need locked (or possibly locked) units, or more than is held */
  firstProblem: InstalmentCheck | null;
}

/** Units in the order they'd be sold (oldest first), with the day each is free to sell. */
interface QueueEntry {
  units: number;
  /** money put in for these units */
  cost: number;
  /** purchase date, or null for units bought before the first saved order */
  boughtOn: string | null;
  /** first day it can be sold: "" when never locked, null when not known (ELSS units with no date and no bound) */
  freeFrom: string | null;
}

/**
 * Check a plan's next instalments against the fund's purchase lots. Units are
 * sold oldest first (as the tax rules do), so units with no known date go
 * first, then each saved purchase. ELSS units are locked for 3 years from their
 * purchase date; units with no known date were bought before the first saved
 * order and are free 3 years after it at the latest. Future purchases (SIPs)
 * are not counted, so the check errs on the careful side. Values and gains use
 * today's NAV; the cost of units with no known date is the fund's average.
 */
export function planSchedule(plan: Pick<MfPlan, "amount" | "units" | "day_of_month" | "starts_on" | "ends_on" | "status">, fund: PlanFund, elss: boolean, fundLots: FundLots | undefined, today = new Date(), count = 12): PlanSchedule {
  const nav = fund.units > 0 ? fund.current / fund.units : 0;
  const todayKey = todayISO(today);
  const lots = fundLots?.lots ?? [];
  const firstOrder = fundLots?.firstOrder ?? null;
  const unknownUnits = fundLots ? fundLots.unknownUnits : fund.units;
  const queue: QueueEntry[] = [];
  if (unknownUnits > 0)
    queue.push({
      units: unknownUnits,
      cost: unknownUnits * (fund.units > 0 ? fund.invested / fund.units : 0),
      boughtOn: null,
      freeFrom: !elss ? "" : firstOrder ? addYears(firstOrder, TAX.elssLockYears) : null,
    });
  for (const lot of lots) queue.push({ units: lot.units, cost: lot.cost, boughtOn: lot.date, freeFrom: elss ? addYears(lot.date, TAX.elssLockYears) : "" });

  const isFree = (entry: QueueEntry, day: string) => entry.freeFrom !== null && entry.freeFrom <= day;
  const freeUnits = (day: string) => queue.reduce((total, entry) => total + (isFree(entry, day) ? entry.units : 0), 0);
  const lockedToday = queue.filter((entry) => entry.boughtOn && !isFree(entry, todayKey)).reduce((total, entry) => total + entry.units, 0);
  const maybeLockedToday = queue.filter((entry) => !entry.boughtOn && !isFree(entry, todayKey)).reduce((total, entry) => total + entry.units, 0);
  const unlockedToday = freeUnits(todayKey);

  const instalments: InstalmentCheck[] = [];
  for (const date of upcomingInstalments(plan, today, count)) {
    const unitsNeeded = plan.units ?? (nav > 0 && plan.amount ? plan.amount / nav : 0);
    const check: InstalmentCheck = { date, fy: fyOf(parseISO(date)), unitsNeeded, unlockedBefore: freeUnits(date), lockedNeeded: 0, maybeLockedNeeded: 0, missingUnits: 0, longTermGain: 0, shortTermGain: 0 };
    let left = unitsNeeded;
    while (left > 1e-9 && queue.length) {
      const oldest = queue[0];
      const taken = Math.min(left, oldest.units);
      const takenCost = oldest.cost * (taken / oldest.units);
      if (!isFree(oldest, date)) {
        if (oldest.boughtOn) check.lockedNeeded += taken;
        else check.maybeLockedNeeded += taken;
      }
      const gain = taken * nav - takenCost;
      // Long-term only when the purchase date (or, for undated units, the first saved order they predate) is old enough; otherwise counted as short-term to be careful.
      const heldSince = oldest.boughtOn ?? firstOrder;
      if (heldSince && addMonths(heldSince, TAX.longTermMonths) < date) check.longTermGain += gain;
      else check.shortTermGain += gain;
      oldest.units -= taken;
      oldest.cost -= takenCost;
      if (oldest.units <= 1e-9) queue.shift();
      left -= taken;
    }
    if (left > 1e-9) check.missingUnits = left;
    instalments.push(check);
  }
  const firstProblem = instalments.find((check) => check.lockedNeeded > 1e-9 || check.maybeLockedNeeded > 1e-9 || check.missingUnits > 1e-9) ?? null;
  return { elss, nav, unlockedToday, lockedToday, maybeLockedToday, instalments, firstProblem };
}

/** Tax on equity-fund instalments in one financial year. */
export interface PlanTax {
  fy: string;
  instalments: number;
  longTermGain: number;
  shortTermGain: number;
  /** tax-free long-term gains left this year before these instalments */
  exemptionLeft: number;
  /** long-term gains above what's left of the exemption */
  taxableLongTerm: number;
  longTermTax: number;
  shortTermTax: number;
}

/**
 * Equity tax on a plan's instalments in financial year `fy`: long-term gains
 * over the yearly exemption (₹1.25 L, less gains already booked) at 12.5%,
 * short-term gains at 20%. Losses in the year count against gains of the same
 * kind only, which is a simplification.
 */
export function planTax(instalments: InstalmentCheck[], bookedLongTerm: number, fy = fyOf()): PlanTax {
  const inYear = instalments.filter((check) => check.fy === fy);
  const longTermGain = inYear.reduce((total, check) => total + check.longTermGain, 0);
  const shortTermGain = inYear.reduce((total, check) => total + check.shortTermGain, 0);
  const exemptionLeft = Math.max(0, TAX.ltcgExemption - Math.max(0, bookedLongTerm));
  const taxableLongTerm = Math.max(0, longTermGain - exemptionLeft);
  return {
    fy,
    instalments: inYear.length,
    longTermGain,
    shortTermGain,
    exemptionLeft,
    taxableLongTerm,
    longTermTax: taxableLongTerm * (TAX.ltcgRate / 100),
    shortTermTax: Math.max(0, shortTermGain) * (TAX.stcgRate / 100),
  };
}

// ---------------------------------------------------------------- plans from the browser

/** Longest text accepted for names and ids. */
const MAX_TEXT = 200;
const isText = (value: unknown, maxLength = MAX_TEXT): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
const isPositive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value < 1e12;

/** A checked plan (without its id), or the reason it was refused. */
export type PlanInput = { plan: Omit<MfPlan, "id">; error?: undefined } | { error: string };

/**
 * Check a plan sent from the browser: SWP needs a fund and either a monthly
 * amount or units; STP needs two different funds and an amount; a day of the
 * month 1–31; a start date and an optional end on or after it.
 */
export function parsePlanInput(body: unknown): PlanInput {
  if (!body || typeof body !== "object") return { error: "Send the plan as JSON." };
  const input = body as Record<string, unknown>;
  const kind = input.kind;
  if (kind !== "swp" && kind !== "stp") return { error: "kind must be swp or stp." };
  if (!isText(input.from_fund_id, 40)) return { error: "Pick the fund to take money from." };
  const amount = isPositive(input.amount) ? Math.round(input.amount * 100) / 100 : null;
  const units = kind === "swp" && isPositive(input.units) ? input.units : null;
  if ((amount == null) === (units == null)) return { error: kind === "swp" ? "Set either a monthly amount or a number of units, not both." : "Set the monthly amount to transfer." };
  const toFundId = kind === "stp" ? input.to_fund_id : null;
  if (kind === "stp" && (!isText(toFundId, 40) || toFundId === input.from_fund_id)) return { error: "Pick a different fund to transfer into." };
  const day = Number(input.day_of_month);
  if (!Number.isInteger(day) || day < 1 || day > 31) return { error: "Day of the month must be 1 to 31." };
  if (!isIsoDate(input.starts_on)) return { error: "Start date must be YYYY-MM-DD." };
  const endsOn = input.ends_on == null || input.ends_on === "" ? null : input.ends_on;
  if (endsOn != null && (!isIsoDate(endsOn) || endsOn < input.starts_on)) return { error: "End date must be YYYY-MM-DD, on or after the start." };
  const status = input.status === "paused" ? "paused" : "active";
  return {
    plan: {
      kind,
      from_fund_id: input.from_fund_id,
      from_fund: isText(input.from_fund) ? input.from_fund : null,
      to_fund_id: kind === "stp" ? (toFundId as string) : null,
      to_fund: kind === "stp" && isText(input.to_fund) ? input.to_fund : null,
      amount,
      units,
      day_of_month: day,
      starts_on: input.starts_on,
      ends_on: endsOn,
      status,
    },
  };
}

// ---------------------------------------------------------------- recording from Coin

/** Most rows accepted in one request (Coin shows at most 3 months). */
const MAX_TRANSACTION_ROWS = 2000;
/** Largest request body accepted, in bytes. */
export const MAX_TRANSACTION_BYTES = 1_000_000;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date as Coin, Console or a person writes it, as YYYY-MM-DD: 2026-12-05,
 * 05-12-2026, 05/12/2026, 5 Dec 2026, Dec 5, 2026 (a time after it is ignored).
 * Day-first for numeric dates, as in India. Null when it isn't a real date.
 */
export function parseTradeDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  let year: number;
  let month: number;
  let day: number;
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = text.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s-,]+(\d{4})/))) [day, month, year] = [Number(match[1]), MONTHS.indexOf(match[2]) + 1, Number(match[3])];
  else if ((match = text.match(/^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/))) [month, day, year] = [MONTHS.indexOf(match[1]) + 1, Number(match[2]), Number(match[3])];
  else return null;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return month >= 1 && isIsoDate(iso) ? iso : null;
}

/** A rupee or unit figure from a number or text like "₹1,25,000.50"; null when missing or not a number. */
export function parseFigure(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[₹,\s]|rs\.?|inr/gi, "");
  if (!cleaned || !/^-?\d*\.?\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

/**
 * What an order type from Coin means here: a redemption (SWP instalments and
 * one-off redemptions), the out or in leg of a switch (STP), or null for
 * anything else (purchases, SIP buys), which is skipped.
 */
export function transactionKind(value: unknown): TransactionKind | null {
  if (typeof value !== "string") return null;
  const text = value.toLowerCase();
  if (/switch[\s_-]*in|stp[\s_-]*in|transfer[\s_-]*in/.test(text)) return "switch_in";
  if (/switch[\s_-]*out|stp[\s_-]*out|transfer[\s_-]*out/.test(text)) return "switch_out";
  if (/redeem|redemption|swp|withdraw|\bsell\b/.test(text)) return "redemption";
  return null;
}

/** Order statuses that mean nothing happened. */
const NOT_DONE = /fail|cancel|reject|pending|open|processing/i;

/** Checked transactions and how many rows were skipped (purchases, failed or cancelled orders), or the reason the request was refused. */
export type TransactionParse = { transactions: PlanTransaction[]; skipped: number; error?: undefined } | { error: string };

/** A stable id for a row that has no order id, so recording the same row twice adds nothing. */
const derivedOrderId = (source: TransactionSource, date: string, kind: TransactionKind, fund: string, amount: number) =>
  `${source}-${date}-${kind}-${fund.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}-${Math.round(amount * 100)}`;

/**
 * One row from Coin, the manual form or a pasted table, checked: a date, a
 * fund name, a type that is a redemption or a switch leg, and an amount.
 * Returns the transaction, "skip" for rows that aren't redemptions or
 * switches (or didn't go through), or an error message.
 */
function checkRow(row: Record<string, unknown>, source: TransactionSource): PlanTransaction | "skip" | string {
  const status = row.status;
  if (typeof status === "string" && NOT_DONE.test(status) && !/complete|processed|allotted|success/i.test(status)) return "skip";
  const kind = transactionKind(row.type ?? row.kind ?? row.transaction_type);
  if (!kind) return "skip";
  const date = parseTradeDate(row.date ?? row.traded_on);
  if (!date) return "needs a date (YYYY-MM-DD or DD-MM-YYYY)";
  const fund = typeof row.fund === "string" ? row.fund.trim() : "";
  if (!fund || fund.length > MAX_TEXT) return "needs the fund name";
  const amount = parseFigure(row.amount);
  if (amount == null || amount < 0 || amount >= 1e12) return "needs an amount in rupees";
  const units = parseFigure(row.units);
  const nav = parseFigure(row.nav);
  const fundIdText = row.fund_id ?? row.isin;
  const orderText = row.order_id;
  const orderId = isText(orderText, 64) ? orderText.trim() : derivedOrderId(source, date, kind, fund, amount);
  return {
    order_id: orderId,
    kind,
    traded_on: date,
    fund_id: isText(fundIdText, 40) ? fundIdText.trim().toUpperCase() : null,
    fund,
    amount,
    units: units != null && units >= 0 ? units : null,
    nav: nav != null && nav > 0 ? nav : null,
    plan_id: isText(row.plan_id, 64) ? row.plan_id : null,
    source,
  };
}

/**
 * Check `{ transactions: [...] }` sent to the Coin ingest or the manual and
 * paste routes. Each row: `order_id`, `date`, `fund`, `fund_id` (ISIN,
 * optional), `type` (as Coin shows it), `amount`, `units`, `nav`, `status`.
 * Purchases and orders that didn't go through are skipped, not refused.
 */
export function parseTransactions(body: unknown, source: TransactionSource): TransactionParse {
  if (!body || typeof body !== "object") return { error: "Send JSON: { transactions: [...] }." };
  const rows = (body as Record<string, unknown>).transactions;
  if (!Array.isArray(rows)) return { error: "transactions must be a list." };
  if (rows.length > MAX_TRANSACTION_ROWS) return { error: `At most ${MAX_TRANSACTION_ROWS} rows at a time.` };
  const transactions: PlanTransaction[] = [];
  let skipped = 0;
  for (const [index, row] of rows.entries()) {
    if (!row || typeof row !== "object") return { error: `transactions[${index}] must be an object.` };
    const checked = checkRow(row as Record<string, unknown>, source);
    if (checked === "skip") skipped++;
    else if (typeof checked === "string") return { error: `transactions[${index}] ${checked}.` };
    else transactions.push(checked);
  }
  // The same order sent twice in one request counts once (the last copy wins).
  const unique = new Map(transactions.map((transaction) => [`${transaction.order_id}|${transaction.kind}`, transaction]));
  return { transactions: [...unique.values()], skipped };
}

/** Header words that name each column of a pasted table. */
const COLUMN_NAMES: [field: string, pattern: RegExp][] = [
  ["order_id", /order\s*(id|no|number|#)|^order$|reference/],
  ["isin", /isin/],
  ["date", /date|time|traded/],
  ["type", /type|transaction|side/],
  ["fund", /fund|scheme|instrument/],
  ["amount", /amount|value/],
  ["units", /unit|quantity|qty/],
  ["nav", /nav|price/],
  ["status", /status/],
];

/** Split one line of a pasted table on tabs, or on commas outside double quotes. */
function splitLine(line: string, delimiter: string): string[] {
  if (delimiter === "\t") return line.split("\t").map((cell) => cell.trim());
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (const character of line) {
    if (character === '"') quoted = !quoted;
    else if (character === delimiter && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else cell += character;
  }
  cells.push(cell.trim());
  return cells;
}

/** A pasted table read into rows, with the problems found per line. */
export interface PastedTable {
  transactions: PlanTransaction[];
  skipped: number;
  errors: string[];
}

/**
 * Read a table copied from Coin's order history (or a spreadsheet): a header
 * row naming the columns (date, fund, type, amount, units, NAV, order id,
 * status, in any order), then one order per line, tab- or comma-separated.
 */
export function parsePastedTable(text: string): PastedTable {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return { transactions: [], skipped: 0, errors: ["Paste a header row and at least one order."] };
  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const header = splitLine(lines[0], delimiter).map((cell) => cell.toLowerCase());
  const columns: Record<string, number> = {};
  header.forEach((cell, index) => {
    const match = COLUMN_NAMES.find(([field, pattern]) => columns[field] === undefined && pattern.test(cell));
    if (match) columns[match[0]] = index;
  });
  const missing = ["date", "fund", "type", "amount"].filter((field) => columns[field] === undefined);
  if (missing.length) return { transactions: [], skipped: 0, errors: [`The header row needs columns for ${missing.join(", ")}.`] };
  if (lines.length - 1 > MAX_TRANSACTION_ROWS) return { transactions: [], skipped: 0, errors: [`At most ${MAX_TRANSACTION_ROWS} rows at a time.`] };
  const transactions: PlanTransaction[] = [];
  const errors: string[] = [];
  let skipped = 0;
  lines.slice(1).forEach((line, index) => {
    const cells = splitLine(line, delimiter);
    const row = Object.fromEntries(Object.entries(columns).map(([field, column]) => [field, cells[column] ?? ""]));
    if (!row.order_id) delete row.order_id;
    const checked = checkRow(row, "paste");
    if (checked === "skip") skipped++;
    else if (typeof checked === "string") errors.push(`Line ${index + 2}: ${checked}.`);
    else transactions.push(checked);
  });
  return { transactions, skipped, errors };
}

/** True when a saved row differs from an incoming one in anything that matters. */
const changed = (incoming: PlanTransaction, saved: Partial<PlanTransaction>) =>
  String(saved.traded_on ?? "").slice(0, 10) !== incoming.traded_on ||
  (saved.fund_id ?? null) !== incoming.fund_id ||
  saved.fund !== incoming.fund ||
  Number(saved.amount) !== incoming.amount ||
  (saved.units == null ? null : Number(saved.units)) !== incoming.units ||
  (saved.nav == null ? null : Number(saved.nav)) !== incoming.nav ||
  (saved.plan_id ?? null) !== incoming.plan_id;

/** Only the rows that are new or differ from what's saved (keyed by order id and kind), so recording again writes nothing. */
export function transactionsToSave(incoming: PlanTransaction[], saved: Partial<PlanTransaction>[]): PlanTransaction[] {
  const byKey = new Map(saved.map((row) => [`${row.order_id}|${row.kind}`, row]));
  return incoming.filter((transaction) => {
    const previous = byKey.get(`${transaction.order_id}|${transaction.kind}`);
    return !previous || changed(transaction, previous);
  });
}

/** Names compared loosely: lower case, plan words and punctuation dropped. */
const looseName = (name: string | null) => (name ?? "").toLowerCase().replace(/\b(direct|regular|plan|growth|option|fund)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Tie each transaction with no plan to the one plan it can belong to: a
 * redemption to an SWP from that fund, a switch-out to an STP from it, a
 * switch-in to an STP into it (by ISIN, or by name when Coin gave no ISIN).
 * Left alone when no plan or more than one fits.
 */
export function matchToPlans(transactions: PlanTransaction[], plans: Pick<MfPlan, "id" | "kind" | "from_fund_id" | "from_fund" | "to_fund_id" | "to_fund">[]): PlanTransaction[] {
  return transactions.map((transaction) => {
    if (transaction.plan_id) return transaction;
    const sameFund = (fundId: string | null, fundName: string | null) => (transaction.fund_id && fundId ? transaction.fund_id === fundId : looseName(transaction.fund) !== "" && looseName(transaction.fund) === looseName(fundName));
    const candidates = plans.filter((plan) =>
      transaction.kind === "redemption" ? plan.kind === "swp" && sameFund(plan.from_fund_id, plan.from_fund) : transaction.kind === "switch_out" ? plan.kind === "stp" && sameFund(plan.from_fund_id, plan.from_fund) : plan.kind === "stp" && sameFund(plan.to_fund_id, plan.to_fund),
    );
    return candidates.length === 1 ? { ...transaction, plan_id: candidates[0].id } : transaction;
  });
}

/** Recorded money per plan: how many instalments, their total and the latest one. */
export interface PlanRecord {
  count: number;
  total: number;
  last: PlanTransaction | null;
}

/** What has been recorded for each plan (switch-ins are left out so an STP's money isn't counted twice). */
export function recordsByPlan(transactions: PlanTransaction[]): Record<string, PlanRecord> {
  const records: Record<string, PlanRecord> = {};
  for (const transaction of transactions) {
    if (!transaction.plan_id || transaction.kind === "switch_in") continue;
    const record = (records[transaction.plan_id] ??= { count: 0, total: 0, last: null });
    record.count++;
    record.total += transaction.amount;
    if (!record.last || transaction.traded_on > record.last.traded_on) record.last = transaction;
  }
  return records;
}

/** True when a database error says the plan tables (migration 0009) aren't there. */
export const missingPlanTables = (message: string) => /mf_plans|mf_plan_transactions/.test(message) && /exist|schema cache|could not find|not find/i.test(message);
