/**
 * SIP history by financial year: tradebook import, and the fund × month grid.
 * Pure; tested in scripts/test-sip-history.ts.
 */
import { parseCsv } from "./insights";

/** A mutual fund order, captured from Kite or imported from a Console tradebook. */
export interface MfOrder {
  order_key: string;
  source: "kite" | "import";
  fund_id: string | null;
  fund: string | null;
  transaction_type: "BUY" | "SELL";
  is_sip: boolean | null;
  status: string | null;
  amount: number;
  units: number | null;
  nav: number | null;
  traded_on: string; // YYYY-MM-DD
  folio?: string | null;
}

/** Money put in per fund per month from Miradhana's own money-in log (fallback when no orders exist). */
export interface LogMove {
  at: string;
  instrument_id: string;
  name: string | null;
  amount: number;
}

// ------------------------------------------------------------------ tradebook import

const findColumn = (header: string[], ...names: RegExp[]) => header.findIndex((cell) => names.some((name) => name.test(cell)));

/**
 * Zerodha Console tradebook (mutual funds) CSV → orders. Columns used:
 * symbol, isin, trade_date, trade_type, quantity, price, trade_id, order_id.
 * Order ids match what Kite returns, so importing and live capture don't double count.
 */
export function parseTradebook(text: string): { orders: MfOrder[]; skipped: number; error?: string } {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const headerIndex = rows.findIndex((row) => row.some((cell) => /trade[_ ]?date/i.test(cell)) && row.some((cell) => /quantity/i.test(cell)));
  if (headerIndex < 0) return { orders: [], skipped: 0, error: "This doesn't look like a Console tradebook: no trade_date and quantity columns." };
  const header = rows[headerIndex].map((cell) => cell.trim().toLowerCase());
  const symbolColumn = findColumn(header, /^symbol$/, /scheme|fund/);
  const iIsin = findColumn(header, /^isin$/);
  const iDate = findColumn(header, /trade[_ ]?date/);
  const iType = findColumn(header, /trade[_ ]?type/, /^type$/, /buy.?sell/);
  const quantityColumn = findColumn(header, /^quantity$/, /units/);
  const iPrice = findColumn(header, /^price$/, /^nav$/);
  const iTrade = findColumn(header, /trade[_ ]?id/);
  const iOrder = findColumn(header, /^order[_ ]?id$/);
  const segmentColumn = findColumn(header, /^segment$/);
  const orders: MfOrder[] = [];
  let skipped = 0;
  for (const csvRow of rows.slice(headerIndex + 1)) {
    const date = (csvRow[iDate] ?? "").trim().slice(0, 10);
    const qty = Number((csvRow[quantityColumn] ?? "").replace(/,/g, ""));
    const price = Number((csvRow[iPrice] ?? "").replace(/,/g, ""));
    const type = (csvRow[iType] ?? "").trim().toUpperCase();
    if (segmentColumn >= 0 && csvRow[segmentColumn] && !/MF/i.test(csvRow[segmentColumn])) {
      skipped++;
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(qty > 0) || !(price > 0) || !/^(BUY|SELL)$/.test(type)) {
      skipped++;
      continue;
    }
    const orderId = (iOrder >= 0 ? csvRow[iOrder] : "")?.trim();
    const tradeId = (iTrade >= 0 ? csvRow[iTrade] : "")?.trim();
    const key = orderId ? orderId : tradeId ? `trade:${tradeId}` : `import:${date}:${csvRow[iIsin] ?? csvRow[symbolColumn]}:${qty}:${price}`;
    orders.push({
      order_key: key,
      source: "import",
      fund_id: (iIsin >= 0 ? csvRow[iIsin] : "")?.trim() || null,
      fund: (symbolColumn >= 0 ? csvRow[symbolColumn] : "")?.trim() || null,
      transaction_type: type as "BUY" | "SELL",
      is_sip: null,
      status: "COMPLETE",
      amount: Math.round(qty * price * 100) / 100,
      units: qty,
      nav: price,
      traded_on: date,
    });
  }
  // A Console export can list several trades for one order: merge them.
  const merged = new Map<string, MfOrder>();
  for (const mfOrder of orders) {
    const existing = merged.get(mfOrder.order_key);
    if (!existing) merged.set(mfOrder.order_key, { ...mfOrder });
    else {
      existing.amount = Math.round((existing.amount + mfOrder.amount) * 100) / 100;
      existing.units = (existing.units ?? 0) + (mfOrder.units ?? 0);
      existing.nav = existing.units ? existing.amount / existing.units : existing.nav;
    }
  }
  return { orders: [...merged.values()], skipped };
}

// ------------------------------------------------------------------ financial year grid

/** The fields that identify one fund order whatever its source. */
type OrderIdentity = Pick<MfOrder, "fund_id" | "fund" | "transaction_type" | "units" | "traded_on"> & Partial<Pick<MfOrder, "source" | "is_sip">>;

/**
 * Same fund, same day, buy or sell, same units (to 3 decimals): one order.
 * Kite's order API and Console's tradebook give the same order different ids,
 * so the order id alone can't tell. Funds without an ISIN match on their name.
 */
export function orderIdentity(order: OrderIdentity): string | null {
  if (order.units == null) return null;
  const fundKey = order.fund_id ?? (order.fund ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return [fundKey, String(order.traded_on).slice(0, 10), order.transaction_type, Number(order.units).toFixed(3)].join("|");
}

/**
 * Orders with the same identity (see {@link orderIdentity}) counted once:
 * the Kite copy is kept, since it knows whether the order was a SIP, and a
 * SIP flag on any copy is kept. Orders without units are left alone.
 * Order of the list is kept.
 */
export function withoutDuplicateOrders<Order extends OrderIdentity>(orders: Order[]): Order[] {
  const kept = new Map<string, number>();
  const result: Order[] = [];
  for (const order of orders) {
    const identity = orderIdentity(order);
    if (identity == null) {
      result.push(order);
      continue;
    }
    const index = kept.get(identity);
    if (index == null) {
      kept.set(identity, result.length);
      result.push(order);
      continue;
    }
    const existing = result[index];
    const preferred = existing.source !== "kite" && order.source === "kite" ? order : existing;
    result[index] = { ...preferred, is_sip: existing.is_sip || order.is_sip ? true : (preferred.is_sip ?? null) };
  }
  return result;
}

/** "2026-27" → Apr 2026 … Mar 2027 as "YYYY-MM" keys. */
export function fyMonths(fy: string): string[] {
  const startYear = Number(fy.slice(0, 4));
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(startYear, 3 + index, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
}

/** The financial year a date falls in: "2027-02-01" → "2026-27". */
export const fyOfDate = (iso: string) => {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
};

interface Cell {
  amount: number;
  units: number;
  count: number;
  /** average NAV across the month's buys, when known */
  nav: number | null;
  source: "orders" | "log";
}

/** One fund's row in the SIP history grid for a financial year. */
export interface FundYear {
  fund_id: string;
  name: string;
  cells: Record<string, Cell>;
  total: number;
  months: number;
  /** most common monthly amount: the SIP size */
  usual: number | null;
  /** months in the year (up to today) with no buy, for funds that look like a SIP */
  missed: string[];
  looksLikeSip: boolean;
}

const key = (iso: string) => iso.slice(0, 7);

/**
 * The fund × month grid for one financial year. Completed buys from orders
 * come first; months with no orders for a fund fall back to Miradhana's
 * money-in log. A fund counts as a SIP when it has buys in 3+ months of the
 * year or the broker marked an order as SIP.
 */
export function sipYear(fy: string, orders: MfOrder[], log: LogMove[] = [], today = new Date()) {
  const months = fyMonths(fy);
  const inYear = new Set(months);
  const nowKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const funds = new Map<string, FundYear & { sipFlag: boolean }>();
  const get = (id: string, name: string) => {
    let fund = funds.get(id);
    if (!fund) {
      fund = { fund_id: id, name, cells: {}, total: 0, months: 0, usual: null, missed: [], looksLikeSip: false, sipFlag: false };
      funds.set(id, fund);
    }
    if (name && (!fund.name || fund.name === fund.fund_id)) fund.name = name;
    return fund;
  };
  for (const mfOrder of orders) {
    if (mfOrder.transaction_type !== "BUY" || (mfOrder.status && !/COMPLETE/i.test(mfOrder.status))) continue;
    const monthKey = key(mfOrder.traded_on);
    if (!inYear.has(monthKey)) continue;
    const fund = get(mfOrder.fund_id ?? mfOrder.fund ?? "unknown", mfOrder.fund ?? mfOrder.fund_id ?? "Unknown fund");
    const cell = (fund.cells[monthKey] ??= { amount: 0, units: 0, count: 0, nav: null, source: "orders" });
    cell.amount += mfOrder.amount;
    cell.units += mfOrder.units ?? 0;
    cell.count++;
    cell.nav = cell.units ? cell.amount / cell.units : null;
    if (mfOrder.is_sip) fund.sipFlag = true;
  }
  for (const logMove of log) {
    const monthKey = key(logMove.at);
    if (!inYear.has(monthKey) || !(logMove.amount > 0)) continue;
    const fund = get(logMove.instrument_id, logMove.name ?? logMove.instrument_id);
    if (fund.cells[monthKey]?.source === "orders") continue;
    const cell = (fund.cells[monthKey] ??= { amount: 0, units: 0, count: 0, nav: null, source: "log" });
    cell.amount += logMove.amount;
    cell.count++;
  }
  const out: FundYear[] = [];
  for (const fundRecord of funds.values()) {
    const monthKeys = Object.keys(fundRecord.cells);
    fundRecord.total = monthKeys.reduce((total, monthKey) => total + fundRecord.cells[monthKey].amount, 0);
    fundRecord.months = monthKeys.length;
    const frequency = new Map<number, number>();
    for (const month of monthKeys) {
      const rounded = Math.round(fundRecord.cells[month].amount);
      frequency.set(rounded, (frequency.get(rounded) ?? 0) + 1);
    }
    fundRecord.usual = [...frequency.entries()].sort((left, right) => right[1] - left[1] || right[0] - left[0])[0]?.[0] ?? null;
    fundRecord.looksLikeSip = fundRecord.sipFlag || fundRecord.months >= 3;
    if (fundRecord.looksLikeSip) {
      const first = monthKeys.sort()[0];
      fundRecord.missed = months.filter((month) => month >= first && month < nowKey && !fundRecord.cells[month]);
    }
    const { sipFlag: _sipFlag, ...rest } = fundRecord;
    out.push(rest);
  }
  out.sort((left, right) => right.total - left.total);
  const totals = Object.fromEntries(months.map((month) => [month, out.reduce((total, fundYear) => total + (fundYear.cells[month]?.amount ?? 0), 0)]));
  return { fy, months, funds: out, totals, total: out.reduce((total, fundYear) => total + fundYear.total, 0), usesLog: out.some((fundYear) => Object.values(fundYear.cells).some((value) => value.source === "log")) };
}

/** Financial years that have any data, newest first. */
export function yearsWithData(orders: MfOrder[], log: LogMove[]) {
  return [...new Set([...orders.map((order) => fyOfDate(order.traded_on)), ...log.map((logMove) => fyOfDate(logMove.at))])].sort().reverse();
}
