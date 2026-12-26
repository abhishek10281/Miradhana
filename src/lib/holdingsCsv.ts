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
import { stockKind } from "./instruments";
import type { SipInfo, StockHolding } from "./portfolioData";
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

/** Column names brokers use in their holdings exports, by what they hold (compared without case, spaces or punctuation). */
const EXPORT_COLUMNS = {
  symbol: ["symbol", "tradingsymbol", "scrip", "scripname", "scripcode", "stock", "stockname", "instrument", "companyname", "security", "securityname"],
  isin: ["isin", "isincode"],
  quantity: ["quantity", "qty", "holdingqty", "holdingquantity", "totalqty", "totalquantity", "netqty", "availableqty", "freeqty"],
  averagePrice: ["avgprice", "averageprice", "avgcost", "averagecost", "buyavg", "buyaverage", "buyprice", "avgbuyprice", "averagebuyprice", "avgtradedprice", "avgtradingprice"],
  lastPrice: ["ltp", "lastprice", "lasttradedprice", "currentprice", "cmp", "closeprice", "closingprice", "marketprice"],
  invested: ["investedvalue", "investedamount", "invested", "buyvalue", "investmentvalue", "costvalue", "totalcost"],
  current: ["currentvalue", "marketvalue", "presentvalue", "closingvalue", "value"],
  dayChange: ["daychange%", "daychangepercent", "daychangepercentage", "dayschange%"],
} as const;

const columnKey = (header: string) => header.trim().toLowerCase().replace(/[^a-z0-9%]/g, "");

/** Where an export's header is: the first row with a symbol and a quantity column (exports often start with a title and account lines), or -1. */
const headerRow = (rows: string[][]) =>
  rows.slice(0, 40).findIndex((row) => {
    const keys = row.map(columnKey);
    return (keys.includes("type") && keys.includes("units")) || (keys.some((key) => (EXPORT_COLUMNS.symbol as readonly string[]).includes(key) || key === "isin") && keys.some((key) => (EXPORT_COLUMNS.quantity as readonly string[]).includes(key)));
  });

const csvText = (rows: string[][]) => rows.map((row) => row.map((cell) => (/[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(",")).join("\n");

/**
 * Only the holdings table of an export, as CSV: from the header down, without
 * the lines above and below it that carry the person's name and client code.
 * Null when no row looks like the header. The browser sends this, not the file.
 */
export function holdingsTable(rows: string[][]): string | null {
  const headerAt = headerRow(rows);
  if (headerAt < 0) return null;
  return csvText([rows[headerAt], ...rows.slice(headerAt + 1).filter((row) => row.filter((cell) => cell.trim()).length >= 3)]);
}

/**
 * Reads a stock holdings export from a broker such as Angel One or Groww, or
 * Miradhana's own template. A file with the template's `type` column is read
 * as the template (stocks only are kept: a broker upload holds that broker's
 * demat). Otherwise columns are found by the names brokers use: a symbol (or
 * ISIN), a quantity, and an average price or invested value; a last price or
 * current value gives today's worth (cost when missing). The same symbol on
 * several rows adds up. Pure; tested in scripts/test-holdings-csv.ts.
 */
export function parseBrokerHoldingsCsv(text: string): { stocks: StockHolding[]; problems: string[] } {
  const clean = text.replace(/^\uFEFF/, "");
  const rows = parseCsv(clean).filter((row) => row.some((cell) => cell.trim()));
  if (!rows.length) return { stocks: [], problems: ["The file is empty."] };
  const headerAt = headerRow(rows);
  if (headerAt < 0) return { stocks: [], problems: ["Couldn't find the header row: it needs a symbol (or ISIN) column and a quantity column."] };
  const header = rows[headerAt].map(columnKey);
  if (header.includes("type") && header.includes("units")) {
    const parsed = parseHoldingsCsv(csvText(rows.slice(headerAt)));
    return { stocks: parsed.stocks, problems: parsed.funds.length ? [...parsed.problems, `${parsed.funds.length} fund row(s) left out: a broker upload holds stocks and ETFs.`] : parsed.problems };
  }
  if (rows.length - headerAt - 1 > MAX_HOLDING_ROWS) return { stocks: [], problems: [`Import at most ${MAX_HOLDING_ROWS} rows at a time.`] };
  const find = (names: readonly string[]) => header.findIndex((key) => names.includes(key));
  const columns = Object.fromEntries(Object.entries(EXPORT_COLUMNS).map(([field, names]) => [field, find(names)])) as Record<keyof typeof EXPORT_COLUMNS, number>;
  if (columns.averagePrice < 0 && columns.invested < 0) return { stocks: [], problems: ["The file needs an average price or an invested value column."] };
  const problems: string[] = [];
  const stocks = new Map<string, StockHolding>();
  rows.slice(headerAt + 1).forEach((row, index) => {
    const line = headerAt + index + 2;
    const cell = (column: number) => (column >= 0 ? (row[column] ?? "").trim() : "");
    const isin = cell(columns.isin).toUpperCase();
    const symbol = (cell(columns.symbol) || isin).toUpperCase().replace(/-(EQ|BE|BZ|SM|ST)$/, "").replace(/\s+/g, "");
    if (!symbol || /^(total|grand total)$/i.test(symbol)) return;
    const quantity = amount(cell(columns.quantity));
    const average = amount(cell(columns.averagePrice));
    const investedCell = amount(cell(columns.invested));
    const last = amount(cell(columns.lastPrice));
    const currentCell = amount(cell(columns.current));
    if (quantity == null || Number.isNaN(quantity) || quantity <= 0) return problems.push(`Row ${line}: no quantity for ${symbol}.`);
    const invested = investedCell != null && !Number.isNaN(investedCell) ? investedCell : average != null && !Number.isNaN(average) ? average * quantity : NaN;
    if (Number.isNaN(invested) || invested < 0) return problems.push(`Row ${line}: no average price or invested value for ${symbol}.`);
    const current = currentCell != null && !Number.isNaN(currentCell) ? currentCell : last != null && !Number.isNaN(last) ? last * quantity : invested;
    const dayChange = amount(cell(columns.dayChange)?.replace("%", ""));
    const existing = stocks.get(symbol);
    const totalQuantity = (existing?.quantity ?? 0) + quantity;
    const totalInvested = (existing?.invested ?? 0) + Math.round(invested);
    const totalCurrent = (existing?.current ?? 0) + Math.round(current);
    stocks.set(symbol, {
      symbol,
      exchange: "NSE",
      isin: existing?.isin || isin,
      kind: stockKind(symbol),
      quantity: totalQuantity,
      avgPrice: totalInvested / totalQuantity,
      lastPrice: totalCurrent / totalQuantity,
      invested: totalInvested,
      current: totalCurrent,
      dayChangePct: dayChange != null && !Number.isNaN(dayChange) ? dayChange : 0,
    });
  });
  if (!stocks.size && !problems.length) problems.push("No holdings in the file.");
  return { stocks: [...stocks.values()], problems };
}
