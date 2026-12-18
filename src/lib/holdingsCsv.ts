/**
 * Manual data source: holdings typed into a spreadsheet and pasted or
 * uploaded as CSV. One row per fund or stock; the server saves them as a
 * snapshot exactly like a Kite fetch, so every module works the same way.
 * Pure; tested in scripts/test-holdings-csv.ts.
 *
 * Columns (header row required, any order, case ignored):
 *   type      fund | stock
 *   name      fund name or stock symbol
 *   id        optional: ISIN for a fund, symbol for a stock (default: from the name)
 *   category  funds: Equity | Debt | Gold (default Equity); stocks: Stock | Gold ETF | Index ETF ...
 *   units     units or shares held
 *   invested  money put in, in rupees
 *   current   worth today, in rupees (default: invested)
 *   sip       funds only, optional: monthly SIP in rupees
 */
import { parseCsv } from "./insights";
import type { SipInfo, StockHolding } from "./kite";
import type { Category, Holding } from "./types";

/** What a holdings CSV turned into, with a message per row it couldn't read. */
export interface ParsedHoldings {
  funds: Holding[];
  stocks: StockHolding[];
  /** monthly SIPs by fund id; null when the file has no `sip` column, so saved SIPs aren't touched */
  sips: Record<string, SipInfo> | null;
  problems: string[];
}

/** The header and an example row, offered as a template to download. */
export const HOLDINGS_CSV_TEMPLATE = ["type,name,id,category,units,invested,current,sip", "fund,Example Flexi Cap Fund - Direct Plan,,Equity,1200.5,250000,281000,10000", "fund,Example Liquid Fund - Direct Plan,,Debt,30,90000,93500,", "stock,EXAMPLE,,Stock,10,15000,16200,"].join("\n");

/** Largest number of rows accepted in one import. */
const MAX_HOLDING_ROWS = 2000;

const CATEGORIES: Category[] = ["Equity", "Debt", "Gold"];

/** A stable id for a fund typed without an ISIN: its name in capitals, spaces to dashes. */
export const manualFundId = (name: string) => `MANUAL-${name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;

const amount = (raw: string | undefined) => {
  const cleaned = (raw ?? "").replace(/[₹,\s]/g, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : NaN;
};

/** Reads a holdings CSV; see the column list at the top of this file. Rows that repeat a holding add up. */
export function parseHoldingsCsv(text: string): ParsedHoldings {
  const rows = parseCsv(text.replace(/^\uFEFF/, "")).filter((row) => row.some((cell) => cell.trim()));
  const problems: string[] = [];
  if (!rows.length) return { funds: [], stocks: [], sips: null, problems: ["The file is empty."] };
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const column = (name: string) => header.indexOf(name);
  for (const required of ["type", "name", "units", "invested"]) if (column(required) < 0) problems.push(`Missing the "${required}" column.`);
  if (problems.length) return { funds: [], stocks: [], sips: null, problems };
  if (rows.length - 1 > MAX_HOLDING_ROWS) return { funds: [], stocks: [], sips: null, problems: [`Import at most ${MAX_HOLDING_ROWS} rows at a time.`] };
  const hasSips = column("sip") >= 0;
  const funds = new Map<string, Holding>();
  const stocks = new Map<string, StockHolding>();
  const sips: Record<string, SipInfo> = {};

  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    const cell = (name: string) => (column(name) >= 0 ? (row[column(name)] ?? "").trim() : "");
    const type = cell("type").toLowerCase();
    const name = cell("name");
    const units = amount(cell("units"));
    const invested = amount(cell("invested"));
    const current = amount(cell("current")) ?? invested;
    if (type !== "fund" && type !== "stock") return problems.push(`Row ${line}: type must be "fund" or "stock".`);
    if (!name) return problems.push(`Row ${line}: no name.`);
    if (units == null || Number.isNaN(units) || units < 0 || invested == null || Number.isNaN(invested) || invested < 0 || current == null || Number.isNaN(current) || current < 0)
      return problems.push(`Row ${line}: units, invested and current must be numbers of 0 or more.`);
    if (type === "fund") {
      const typed = cell("category");
      const category = CATEGORIES.find((option) => option.toLowerCase() === typed.toLowerCase()) ?? "Equity";
      if (typed && !CATEGORIES.some((option) => option.toLowerCase() === typed.toLowerCase())) problems.push(`Row ${line}: category "${typed}" read as Equity (use Equity, Debt or Gold).`);
      const id = cell("id") || manualFundId(name);
      const existing = funds.get(id);
      const totalUnits = (existing?.units ?? 0) + units;
      const totalInvested = (existing?.invested ?? 0) + invested;
      const totalCurrent = (existing?.current ?? 0) + current;
      funds.set(id, { id, name, folio: "", category, units: totalUnits, invested: totalInvested, current: totalCurrent, avgNav: totalUnits ? totalInvested / totalUnits : 0, lastNav: totalUnits ? totalCurrent / totalUnits : 0 });
      const sip = amount(cell("sip"));
      if (sip != null && !Number.isNaN(sip) && sip > 0) sips[id] = { amount: (sips[id]?.amount ?? 0) + Math.round(sip), status: "active", stepUp: false, fund: name };
    } else {
      const symbol = (cell("id") || name).toUpperCase().replace(/\s+/g, "");
      const existing = stocks.get(symbol);
      const quantity = (existing?.quantity ?? 0) + units;
      const totalInvested = (existing?.invested ?? 0) + invested;
      const totalCurrent = (existing?.current ?? 0) + current;
      stocks.set(symbol, { symbol, exchange: "NSE", isin: "", kind: cell("category") || existing?.kind || "Stock", quantity, avgPrice: quantity ? totalInvested / quantity : 0, lastPrice: quantity ? totalCurrent / quantity : 0, invested: totalInvested, current: totalCurrent, dayChangePct: 0 });
    }
  });
  return { funds: [...funds.values()], stocks: [...stocks.values()], sips: hasSips ? sips : null, problems };
}
