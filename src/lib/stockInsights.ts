/** Stocks module calculations: concentration warnings, today's movers and sector allocation. Pure; tested in scripts/test-stocks.ts and scripts/test-stock-trades.ts. */
import type { StockHolding } from "./portfolioData";

/** Thresholds for warnings. */
const STOCK_LIMITS = { single: 15, top3: 60, ofEverything: 30, sector: 30 };

interface StockWarning {
  level: "warn" | "info";
  text: string;
}

/**
 * Concentration by value today. Warn when one holding is over 15% of stocks,
 * the top three over 60%, or stocks over 30% of everything in Kite.
 */
export function concentration(stocks: StockHolding[], fundsValue: number) {
  const total = stocks.reduce((sum, stock) => sum + stock.current, 0);
  const rows = [...stocks]
    .map((stock) => ({ symbol: stock.symbol, value: stock.current, share: total ? (stock.current / total) * 100 : 0 }))
    .sort((left, right) => right.value - left.value);
  const top3 = rows.slice(0, 3).reduce((sum, row) => sum + row.share, 0);
  const ofEverything = total + fundsValue > 0 ? (total / (total + fundsValue)) * 100 : 0;
  const warnings: StockWarning[] = [];
  const oversized = rows.filter((row) => row.share > STOCK_LIMITS.single).map((row) => `${row.symbol} (${row.share.toFixed(0)}%)`);
  if (oversized.length) {
    const names = oversized.length > 1 ? `${oversized.slice(0, -1).join(", ")} and ${oversized[oversized.length - 1]} are each` : `${oversized[0]} is`;
    warnings.push({ level: "warn", text: `${names} over ${STOCK_LIMITS.single}% of your stocks. One bad quarter there moves the whole portfolio.` });
  }
  if (rows.length > 3 && top3 > STOCK_LIMITS.top3) warnings.push({ level: "warn", text: `Your top 3 stocks are ${top3.toFixed(0)}% of the stock portfolio (over ${STOCK_LIMITS.top3}%).` });
  if (ofEverything > STOCK_LIMITS.ofEverything) warnings.push({ level: "info", text: `Direct stocks are ${ofEverything.toFixed(0)}% of everything in Kite (over ${STOCK_LIMITS.ofEverything}%).` });
  return { total, rows, top3, ofEverything, warnings };
}

/** Rupee change today, from the day's % change and the current value. */
export const dayChange = (stockHolding: StockHolding) => (stockHolding.dayChangePct ? stockHolding.current - stockHolding.current / (1 + stockHolding.dayChangePct / 100) : 0);

/** Biggest gainers and fallers in the holdings today, and the day's total change. */
export function movers(stocks: StockHolding[], count = 3) {
  const withChange = stocks.map((stock) => ({ symbol: stock.symbol, pct: stock.dayChangePct, amount: dayChange(stock) }));
  const up = withChange.filter((stock) => stock.pct > 0).sort((left, right) => right.pct - left.pct).slice(0, count);
  const down = withChange.filter((stock) => stock.pct < 0).sort((left, right) => left.pct - right.pct).slice(0, count);
  const total = withChange.reduce((sum, stock) => sum + stock.amount, 0);
  const base = stocks.reduce((sum, stock) => sum + stock.current, 0) - total;
  return { up, down, total, pct: base ? (total / base) * 100 : 0 };
}

/** Sector names offered when tagging a stock; any other name can be typed. */
export const SECTOR_SUGGESTIONS = ["Banks", "Financial services", "IT", "FMCG", "Pharma", "Auto", "Energy", "Metals", "Capital goods", "Consumer", "Telecom", "Infrastructure", "Chemicals", "Index ETF", "Gold ETF"];

/** Name used for stocks nobody has tagged yet. */
export const UNTAGGED = "Untagged";

/**
 * Money put in and value today by sector, from the person's own tags.
 * Shares are of money put in (the invested amount leads); a sector over 30%
 * of stocks gets a warning. Untagged stocks are grouped and never warned on.
 */
export function sectorAllocation(stocks: StockHolding[], sectors: Record<string, string>) {
  const groups = new Map<string, { sector: string; invested: number; current: number; symbols: string[] }>();
  for (const stock of stocks) {
    const sector = sectors[stock.symbol]?.trim() || UNTAGGED;
    const group = groups.get(sector) ?? { sector, invested: 0, current: 0, symbols: [] };
    group.invested += stock.invested;
    group.current += stock.current;
    group.symbols.push(stock.symbol);
    groups.set(sector, group);
  }
  const invested = stocks.reduce((sum, stock) => sum + stock.invested, 0);
  const rows = [...groups.values()]
    .map((group) => ({ ...group, share: invested ? (group.invested / invested) * 100 : 0 }))
    .sort((left, right) => right.invested - left.invested);
  const warnings: StockWarning[] = rows
    .filter((row) => row.sector !== UNTAGGED && row.share > STOCK_LIMITS.sector)
    .map((row) => ({ level: "warn", text: `${row.sector} is ${row.share.toFixed(0)}% of the money in your stocks (over ${STOCK_LIMITS.sector}%). One bad patch for the sector hits ${row.symbols.length > 1 ? `all ${row.symbols.length} of ${row.symbols.join(", ")}` : row.symbols[0]}.` }));
  return { rows, warnings, untagged: groups.get(UNTAGGED)?.symbols ?? [], limit: STOCK_LIMITS.sector };
}

/** Where a diverging bar chart puts zero, and each bar's start and length, as % of the track. */
export interface DivergingScale {
  /** position of the zero line, % from the left */
  zero: number;
  bars: { left: number; width: number }[];
}

/**
 * Lays out a diverging bar chart (losses left of zero, gains right) on one
 * scale that uses the whole track: zero sits where the biggest loss and the
 * biggest gain need it, rather than always in the middle. A value that isn't
 * zero gets at least `minWidth` % so a small move still shows as a bar. With
 * only gains zero sits at the left edge; with only losses at the right.
 */
export function divergingScale(values: number[], minWidth = 1.5): DivergingScale {
  const biggestLoss = Math.max(0, ...values.map((value) => -value));
  const biggestGain = Math.max(0, ...values.map((value) => value));
  const span = biggestLoss + biggestGain;
  if (span === 0) return { zero: 0, bars: values.map(() => ({ left: 0, width: 0 })) };
  const zero = (biggestLoss / span) * 100;
  const bars = values.map((value) => {
    if (value === 0) return { left: zero, width: 0 };
    const width = Math.max(minWidth, (Math.abs(value) / span) * 100);
    return value > 0 ? { left: zero, width: Math.min(width, 100 - zero) } : { left: Math.max(0, zero - width), width: Math.min(width, zero) };
  });
  return { zero, bars };
}
