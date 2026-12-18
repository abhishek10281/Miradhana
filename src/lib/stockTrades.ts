/**
 * Equity tradebook: import, FIFO lots, realised gains by financial year,
 * lot detail, tax-free harvesting and returns since the first trade.
 * Pure; tested in scripts/test-stock-trades.ts.
 *
 * Tax rules follow `TAX` in insights.ts (one place, reviewed after each Union
 * Budget): a sale is long-term when the shares were held more than
 * `TAX.longTermMonths` months; shares are matched first in, first out, which
 * is how demat holdings are taxed. Shares bought and sold on the same day are
 * intraday (speculative income), kept apart from capital gains.
 */
import { MIN_XIRR_DAYS, TAX, parseCsv, xirr, type Flow } from "./insights";
import { fyOfDate } from "./sipHistory";

/** One executed equity trade, imported from a Zerodha Console tradebook. */
export interface StockTrade {
  /** exchange, date and trade id together: the same trade imported twice keeps the same key */
  trade_key: string;
  symbol: string;
  isin: string | null;
  exchange: string | null;
  transaction_type: "BUY" | "SELL";
  quantity: number;
  price: number;
  /** YYYY-MM-DD */
  traded_on: string;
  order_id: string | null;
  trade_id: string | null;
}

/** Shares from one purchase that are still held. */
interface OpenLot {
  boughtOn: string;
  quantity: number;
  price: number;
  tradeKey: string;
}

/** Part of a sale matched to one earlier purchase. */
interface MatchedLot {
  boughtOn: string;
  quantity: number;
  buyPrice: number;
  heldDays: number;
  longTerm: boolean;
  gain: number;
}

/** One sale, split into the lots it used up. */
interface StockSale {
  symbol: string;
  soldOn: string;
  fy: string;
  quantity: number;
  salePrice: number;
  /** sale value of the matched shares */
  proceeds: number;
  /** what the matched shares cost */
  cost: number;
  shortTermGain: number;
  longTermGain: number;
  matched: MatchedLot[];
  /** shares sold with no purchase in the imported trades (bought before the first import) */
  unmatchedQuantity: number;
}

/** Shares bought and sold on the same day: speculative income, not capital gains. */
interface IntradayResult {
  symbol: string;
  tradedOn: string;
  fy: string;
  quantity: number;
  gain: number;
}

/** Everything the trades say about one stock. */
export interface StockLedger {
  symbol: string;
  isin: string | null;
  openLots: OpenLot[];
  sales: StockSale[];
  intraday: IntradayResult[];
  openQuantity: number;
  /** cost of the shares still held */
  openCost: number;
  /** money put in and taken out, dated, for XIRR */
  flows: { at: string; amount: number }[];
  firstTrade: string;
}

const DAY = 864e5;
const round2 = (amount: number) => Math.round(amount * 100) / 100;
const timeOf = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const isoOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Whole days from one YYYY-MM-DD date to another. */
export const daysBetween = (from: string, to: string) => Math.round((timeOf(to) - timeOf(from)) / DAY);

/**
 * First date a sale of shares bought on `boughtOn` counts as long-term: the
 * day after the 12-month anniversary (held "more than 12 months"). A 29 Feb
 * or 31st purchase uses the last day of the anniversary month.
 */
export function longTermFrom(boughtOn: string): string {
  const year = Number(boughtOn.slice(0, 4));
  const monthIndex = Number(boughtOn.slice(5, 7)) - 1 + TAX.longTermMonths;
  const day = Number(boughtOn.slice(8, 10));
  const lastDayOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const anniversary = Date.UTC(year, monthIndex, Math.min(day, lastDayOfMonth));
  return isoOf(anniversary + DAY);
}

/** True when a sale on `soldOn` of shares bought on `boughtOn` is long-term. */
export const isLongTerm = (boughtOn: string, soldOn: string) => soldOn >= longTermFrom(boughtOn);

/** Console symbols can carry the series ("IDEA-BE"); holdings and tags use the plain symbol. */
export const plainSymbol = (symbol: string) => symbol.trim().toUpperCase().replace(/-(EQ|BE|BZ|SM|ST)$/, "");

// ------------------------------------------------------------------ tradebook import

const findColumn = (header: string[], ...names: RegExp[]) => header.findIndex((cell) => names.some((name) => name.test(cell)));
const number = (text: string | undefined) => Number((text ?? "").replace(/,/g, "").trim());

/**
 * Zerodha Console tradebook (equity) CSV → trades. Columns used: symbol,
 * isin, trade_date, exchange, segment, trade_type, quantity, price, trade_id,
 * order_id. Only segment EQ rows are kept (funds, F&O and currency are
 * skipped). Each trade is one row, keyed by exchange, date and trade id, so
 * importing the same file again never adds it twice.
 */
export function parseEquityTradebook(text: string): { trades: StockTrade[]; skipped: number; error?: string } {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const headerIndex = rows.findIndex((row) => row.some((cell) => /trade[_ ]?date/i.test(cell)) && row.some((cell) => /quantity/i.test(cell)));
  if (headerIndex < 0) return { trades: [], skipped: 0, error: "This doesn't look like a Console tradebook: no trade_date and quantity columns." };
  const header = rows[headerIndex].map((cell) => cell.trim().toLowerCase());
  const column = {
    symbol: findColumn(header, /^symbol$/, /tradingsymbol/),
    isin: findColumn(header, /^isin$/),
    date: findColumn(header, /trade[_ ]?date/),
    exchange: findColumn(header, /^exchange$/),
    segment: findColumn(header, /^segment$/),
    type: findColumn(header, /trade[_ ]?type/, /^type$/, /buy.?sell/),
    quantity: findColumn(header, /^quantity$/, /^qty$/),
    price: findColumn(header, /^price$/, /trade[_ ]?price/),
    tradeId: findColumn(header, /trade[_ ]?id/),
    orderId: findColumn(header, /^order[_ ]?id$/),
    executedAt: findColumn(header, /execution[_ ]?time/),
  };
  const cellOf = (row: string[], index: number) => (index >= 0 ? (row[index] ?? "").trim() : "");
  const byKey = new Map<string, StockTrade>();
  let skipped = 0;
  for (const row of rows.slice(headerIndex + 1)) {
    const segment = cellOf(row, column.segment).toUpperCase();
    if (segment && segment !== "EQ") {
      skipped++;
      continue;
    }
    const date = cellOf(row, column.date).slice(0, 10);
    const quantity = number(row[column.quantity]);
    const price = number(row[column.price]);
    const type = cellOf(row, column.type).toUpperCase();
    const symbol = plainSymbol(cellOf(row, column.symbol));
    if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !(quantity > 0) || !(price > 0) || !/^(BUY|SELL)$/.test(type)) {
      skipped++;
      continue;
    }
    const exchange = cellOf(row, column.exchange).toUpperCase() || null;
    const tradeId = cellOf(row, column.tradeId) || null;
    const orderId = cellOf(row, column.orderId) || null;
    // Without a trade id, the order id with time, quantity and price still names one fill.
    const key = tradeId ? `${exchange ?? "X"}:${date}:${tradeId}` : `order:${orderId ?? "none"}:${cellOf(row, column.executedAt) || date}:${symbol}:${type}:${quantity}:${price}`;
    byKey.set(key, {
      trade_key: key.slice(0, 120),
      symbol,
      isin: cellOf(row, column.isin) || null,
      exchange,
      transaction_type: type as "BUY" | "SELL",
      quantity,
      price,
      traded_on: date,
      order_id: orderId,
      trade_id: tradeId,
    });
  }
  return { trades: [...byKey.values()], skipped };
}

// ------------------------------------------------------------------ FIFO lots

/**
 * Builds each stock's lots from its trades, oldest first. Per day, shares
 * both bought and sold that day are intraday; the rest of the day's buys
 * become lots and the rest of its sells use up the oldest lots first (FIFO).
 */
export function buildLedgers(trades: StockTrade[]): StockLedger[] {
  const bySymbol = new Map<string, StockTrade[]>();
  for (const trade of trades) {
    const symbol = plainSymbol(trade.symbol);
    bySymbol.set(symbol, [...(bySymbol.get(symbol) ?? []), trade]);
  }
  const ledgers: StockLedger[] = [];
  for (const [symbol, stockTrades] of bySymbol) {
    const sorted = [...stockTrades].sort((left, right) => left.traded_on.localeCompare(right.traded_on) || left.trade_key.localeCompare(right.trade_key));
    const ledger: StockLedger = {
      symbol,
      isin: sorted.find((trade) => trade.isin)?.isin ?? null,
      openLots: [],
      sales: [],
      intraday: [],
      openQuantity: 0,
      openCost: 0,
      flows: sorted.map((trade) => ({ at: trade.traded_on, amount: (trade.transaction_type === "BUY" ? -1 : 1) * trade.quantity * trade.price })),
      firstTrade: sorted[0].traded_on,
    };
    const days = [...new Set(sorted.map((trade) => trade.traded_on))];
    for (const day of days) {
      const dayTrades = sorted.filter((trade) => trade.traded_on === day);
      const buys = dayTrades.filter((trade) => trade.transaction_type === "BUY");
      const sells = dayTrades.filter((trade) => trade.transaction_type === "SELL");
      const boughtQuantity = buys.reduce((total, trade) => total + trade.quantity, 0);
      const soldQuantity = sells.reduce((total, trade) => total + trade.quantity, 0);
      const averageBuy = boughtQuantity ? buys.reduce((total, trade) => total + trade.quantity * trade.price, 0) / boughtQuantity : 0;
      const averageSell = soldQuantity ? sells.reduce((total, trade) => total + trade.quantity * trade.price, 0) / soldQuantity : 0;
      const intradayQuantity = Math.min(boughtQuantity, soldQuantity);
      if (intradayQuantity > 0) ledger.intraday.push({ symbol, tradedOn: day, fy: fyOfDate(day), quantity: intradayQuantity, gain: round2(intradayQuantity * (averageSell - averageBuy)) });
      // What is left after the intraday part: buys become lots (at the day's average price), sells use up lots.
      if (boughtQuantity > intradayQuantity) ledger.openLots.push({ boughtOn: day, quantity: boughtQuantity - intradayQuantity, price: averageBuy, tradeKey: buys[0].trade_key });
      let toSell = soldQuantity - intradayQuantity;
      if (toSell <= 0) continue;
      const sale: StockSale = { symbol, soldOn: day, fy: fyOfDate(day), quantity: toSell, salePrice: averageSell, proceeds: 0, cost: 0, shortTermGain: 0, longTermGain: 0, matched: [], unmatchedQuantity: 0 };
      while (toSell > 0 && ledger.openLots.length) {
        const lot = ledger.openLots[0];
        const used = Math.min(lot.quantity, toSell);
        const longTerm = isLongTerm(lot.boughtOn, day);
        const gain = round2(used * (averageSell - lot.price));
        sale.matched.push({ boughtOn: lot.boughtOn, quantity: used, buyPrice: lot.price, heldDays: daysBetween(lot.boughtOn, day), longTerm, gain });
        sale.proceeds += used * averageSell;
        sale.cost += used * lot.price;
        if (longTerm) sale.longTermGain += gain;
        else sale.shortTermGain += gain;
        lot.quantity -= used;
        toSell -= used;
        if (lot.quantity <= 1e-9) ledger.openLots.shift();
      }
      sale.unmatchedQuantity = toSell;
      sale.proceeds = round2(sale.proceeds);
      sale.cost = round2(sale.cost);
      sale.shortTermGain = round2(sale.shortTermGain);
      sale.longTermGain = round2(sale.longTermGain);
      ledger.sales.push(sale);
    }
    ledger.openQuantity = ledger.openLots.reduce((total, lot) => total + lot.quantity, 0);
    ledger.openCost = round2(ledger.openLots.reduce((total, lot) => total + lot.quantity * lot.price, 0));
    ledgers.push(ledger);
  }
  return ledgers.sort((left, right) => right.openCost - left.openCost || left.symbol.localeCompare(right.symbol));
}

// ------------------------------------------------------------------ realised gains and tax

/** Realised gains and estimated tax for one financial year, from stocks alone. */
export interface YearGains {
  fy: string;
  sales: number;
  proceeds: number;
  cost: number;
  shortTermGain: number;
  longTermGain: number;
  /** same-day trades: taxed as business income at your slab, not included in the tax below */
  intradayGain: number;
  /** short-term losses set off against long-term gains */
  shortTermLossUsed: number;
  /** long-term gains above the tax-free allowance */
  taxableLongTerm: number;
  shortTermTax: number;
  longTermTax: number;
  /** losses left after set-off, which can be carried forward (8 years, if the return is filed on time) */
  lossCarriedForward: number;
  /** shares sold that had no purchase in the imported trades */
  unmatchedQuantity: number;
  saleList: StockSale[];
}

/**
 * Tax on one year's stock gains at the rates in `TAX`. Short-term losses are
 * set off against short-term gains, then long-term gains; long-term losses
 * only against long-term gains. `allowance` is the tax-free long-term amount
 * left for stocks (the full ₹1.25 L unless funds used some of it).
 */
export function taxForYear(shortTermGain: number, longTermGain: number, allowance: number = TAX.ltcgExemption) {
  const shortTermLossUsed = shortTermGain < 0 && longTermGain > 0 ? Math.min(-shortTermGain, longTermGain) : 0;
  const shortAfter = shortTermGain + shortTermLossUsed;
  const longAfter = longTermGain - shortTermLossUsed;
  const taxableLongTerm = Math.max(0, longAfter - Math.max(0, allowance));
  return {
    shortTermLossUsed: round2(shortTermLossUsed),
    taxableLongTerm: round2(taxableLongTerm),
    shortTermTax: round2(Math.max(0, shortAfter) * (TAX.stcgRate / 100)),
    longTermTax: round2(taxableLongTerm * (TAX.ltcgRate / 100)),
    lossCarriedForward: round2(-Math.min(0, shortAfter) - Math.min(0, longAfter)),
  };
}

/** Realised gains grouped by financial year, newest first. */
export function realisedByYear(ledgers: StockLedger[], allowanceByYear: Record<string, number> = {}): YearGains[] {
  const years = new Map<string, { sales: StockSale[]; intraday: IntradayResult[] }>();
  const yearOf = (fy: string) => {
    let entry = years.get(fy);
    if (!entry) years.set(fy, (entry = { sales: [], intraday: [] }));
    return entry;
  };
  for (const ledger of ledgers) {
    for (const sale of ledger.sales) yearOf(sale.fy).sales.push(sale);
    for (const result of ledger.intraday) yearOf(result.fy).intraday.push(result);
  }
  return [...years.entries()]
    .map(([fy, entry]) => {
      const sum = (pick: (sale: StockSale) => number) => round2(entry.sales.reduce((total, sale) => total + pick(sale), 0));
      const shortTermGain = sum((sale) => sale.shortTermGain);
      const longTermGain = sum((sale) => sale.longTermGain);
      return {
        fy,
        sales: entry.sales.length,
        proceeds: sum((sale) => sale.proceeds),
        cost: sum((sale) => sale.cost),
        shortTermGain,
        longTermGain,
        intradayGain: round2(entry.intraday.reduce((total, result) => total + result.gain, 0)),
        ...taxForYear(shortTermGain, longTermGain, allowanceByYear[fy] ?? TAX.ltcgExemption),
        unmatchedQuantity: sum((sale) => sale.unmatchedQuantity),
        saleList: [...entry.sales].sort((left, right) => right.soldOn.localeCompare(left.soldOn)),
      };
    })
    .sort((left, right) => right.fy.localeCompare(left.fy));
}

// ------------------------------------------------------------------ lots held today

/** An open lot with what it would mean to sell it today. */
export interface LotView extends OpenLot {
  cost: number;
  heldDays: number;
  longTermFrom: string;
  longTerm: boolean;
  /** 0 once long-term */
  daysToLongTerm: number;
  /** null when there's no price for the stock */
  value: number | null;
  gain: number | null;
}

/** Open lots of one stock with holding period, days until long-term and gain at `lastPrice`. */
export function lotViews(ledger: StockLedger, lastPrice: number | null, today: string): LotView[] {
  return ledger.openLots.map((lot) => {
    const from = longTermFrom(lot.boughtOn);
    const cost = round2(lot.quantity * lot.price);
    const value = lastPrice ? round2(lot.quantity * lastPrice) : null;
    return {
      ...lot,
      cost,
      heldDays: daysBetween(lot.boughtOn, today),
      longTermFrom: from,
      longTerm: today >= from,
      daysToLongTerm: Math.max(0, daysBetween(today, from)),
      value,
      gain: value === null ? null : round2(value - cost),
    };
  });
}

/** One stock's part of a tax-free harvest: sell this many shares (oldest first) today. */
interface HarvestStep {
  symbol: string;
  quantity: number;
  /** long-term gain those shares would book */
  gain: number;
  cost: number;
  lots: { boughtOn: string; quantity: number }[];
}

/**
 * Which long-term lots to sell today to book gains without tax, up to
 * `room` (the tax-free long-term allowance left this year). Sales always use
 * the oldest shares first, so for each stock only the run of long-term lots
 * from the oldest is usable; a short-term lot ends it. Stocks with the
 * largest gain per share go first so fewer shares are sold. Buying the same
 * shares back raises their cost, which lowers tax on later sales.
 */
export function harvestPlan(ledgers: StockLedger[], prices: Record<string, number>, room: number, today: string) {
  const candidates = ledgers
    .filter((ledger) => prices[ledger.symbol] > 0 && ledger.openLots.length)
    .map((ledger) => {
      const lots = lotViews(ledger, prices[ledger.symbol], today);
      const firstShortTerm = lots.findIndex((lot) => !lot.longTerm);
      return { ledger, usable: firstShortTerm < 0 ? lots : lots.slice(0, firstShortTerm) };
    })
    .filter((candidate) => candidate.usable.some((lot) => (lot.gain ?? 0) > 0))
    .sort((left, right) => prices[right.ledger.symbol] - right.usable[0].price - (prices[left.ledger.symbol] - left.usable[0].price));
  let remaining = Math.max(0, room);
  const steps: HarvestStep[] = [];
  for (const { ledger, usable } of candidates) {
    if (remaining <= 0) break;
    const price = prices[ledger.symbol];
    const step: HarvestStep = { symbol: ledger.symbol, quantity: 0, gain: 0, cost: 0, lots: [] };
    for (const [index, lot] of usable.entries()) {
      const gainPerShare = price - lot.price;
      // A loss-making lot is only worth selling to reach a profitable one behind it.
      if (gainPerShare <= 0 && !usable.slice(index + 1).some((later) => price - later.price > 0)) break;
      const quantity = gainPerShare > 0 ? Math.min(lot.quantity, Math.floor((remaining - step.gain) / gainPerShare)) : lot.quantity;
      if (quantity <= 0) break;
      step.quantity += quantity;
      step.gain = round2(step.gain + quantity * gainPerShare);
      step.cost = round2(step.cost + quantity * lot.price);
      step.lots.push({ boughtOn: lot.boughtOn, quantity });
      if (quantity < lot.quantity) break;
    }
    if (step.quantity > 0 && step.gain > 0) {
      steps.push(step);
      remaining -= step.gain;
    }
  }
  const gain = round2(steps.reduce((total, step) => total + step.gain, 0));
  return { room: Math.max(0, room), steps, gain, roomLeft: round2(Math.max(0, room) - gain) };
}

// ------------------------------------------------------------------ returns since the first trade

/** Money put in, taken out, value today and annualised return for a stock (or all of them). */
export interface TradeReturn {
  symbol: string;
  since: string;
  days: number;
  putIn: number;
  takenOut: number;
  /** open shares at today's price; null when a held stock has no price */
  valueNow: number | null;
  gain: number | null;
  /** annualised; null until MIN_XIRR_DAYS of history or without a price */
  xirr: number | null;
}

const returnOf = (symbol: string, flows: { at: string; amount: number }[], valueNow: number | null, since: string, today: string): TradeReturn => {
  const putIn = round2(-flows.filter((flow) => flow.amount < 0).reduce((total, flow) => total + flow.amount, 0));
  const takenOut = round2(flows.filter((flow) => flow.amount > 0).reduce((total, flow) => total + flow.amount, 0));
  const days = daysBetween(since, today);
  const cashFlows: Flow[] = [...flows, { at: today, amount: valueNow ?? 0 }];
  return {
    symbol,
    since,
    days,
    putIn,
    takenOut,
    valueNow,
    gain: valueNow === null ? null : round2(valueNow + takenOut - putIn),
    xirr: valueNow !== null && days >= MIN_XIRR_DAYS ? xirr(cashFlows) : null,
  };
};

/**
 * Returns since the first imported trade, per stock and for all stocks:
 * every buy is money put in, every sale money taken out, and the shares still
 * held count at today's price.
 */
export function tradeReturns(ledgers: StockLedger[], prices: Record<string, number>, today: string) {
  const valueOf = (ledger: StockLedger) => (ledger.openQuantity <= 0 ? 0 : prices[ledger.symbol] > 0 ? round2(ledger.openQuantity * prices[ledger.symbol]) : null);
  const perStock = ledgers.map((ledger) => returnOf(ledger.symbol, ledger.flows, valueOf(ledger), ledger.firstTrade, today));
  if (!ledgers.length) return { perStock, overall: null };
  const priced = ledgers.filter((ledger) => valueOf(ledger) !== null);
  const since = ledgers.map((ledger) => ledger.firstTrade).sort()[0];
  const overall = returnOf(
    "All stocks",
    priced.flatMap((ledger) => ledger.flows),
    round2(priced.reduce((total, ledger) => total + (valueOf(ledger) ?? 0), 0)),
    since,
    today,
  );
  return { perStock, overall, unpriced: ledgers.filter((ledger) => valueOf(ledger) === null).map((ledger) => ledger.symbol) };
}

// ------------------------------------------------------------------ numbers for the shared tax view

/**
 * What the Finance tax view needs from stocks for one financial year:
 * realised short- and long-term gains (from imported trades), intraday
 * results, and unrealised gains of the shares held today split by whether
 * selling today would be short- or long-term. The tax-free allowance is
 * shared with funds, so it is not applied here.
 */
export function stockTaxNumbers(ledgers: StockLedger[], prices: Record<string, number>, fy: string, today: string) {
  const year = realisedByYear(ledgers).find((gains) => gains.fy === fy);
  let unrealisedShortTerm = 0;
  let unrealisedLongTerm = 0;
  for (const ledger of ledgers) {
    for (const lot of lotViews(ledger, prices[ledger.symbol] ?? null, today)) {
      if (lot.gain === null) continue;
      if (lot.longTerm) unrealisedLongTerm += lot.gain;
      else unrealisedShortTerm += lot.gain;
    }
  }
  return {
    fy,
    realisedShortTerm: year?.shortTermGain ?? 0,
    realisedLongTerm: year?.longTermGain ?? 0,
    intraday: year?.intradayGain ?? 0,
    unrealisedShortTerm: round2(unrealisedShortTerm),
    unrealisedLongTerm: round2(unrealisedLongTerm),
    /** shares held today with no price, so their gains are missing above */
    unpriced: ledgers.filter((ledger) => ledger.openQuantity > 0 && !(prices[ledger.symbol] > 0)).map((ledger) => ledger.symbol),
  };
}

/** Stocks where the shares the trades leave open differ from what Kite holds: usually older tradebooks still to import. */
export function quantityGaps(ledgers: StockLedger[], holdings: { symbol: string; quantity: number }[]) {
  const fromTrades = new Map(ledgers.map((ledger) => [ledger.symbol, ledger.openQuantity]));
  const symbols = new Set([...fromTrades.keys(), ...holdings.map((holding) => plainSymbol(holding.symbol))]);
  const held = new Map(holdings.map((holding) => [plainSymbol(holding.symbol), holding.quantity]));
  return [...symbols]
    .map((symbol) => ({ symbol, trades: fromTrades.get(symbol) ?? 0, held: held.get(symbol) ?? 0 }))
    .filter((gap) => Math.abs(gap.trades - gap.held) > 1e-9)
    .sort((left, right) => left.symbol.localeCompare(right.symbol));
}
