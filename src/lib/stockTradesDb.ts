import "server-only";
import { db } from "@/lib/db";
import { lastSnapshot } from "@/lib/portfolioDb";
import { todayISO } from "@/lib/format";
import { buildLedgers, plainSymbol, stockTaxNumbers, type StockTrade } from "@/lib/stockTrades";

const COLUMNS = "trade_key, symbol, isin, exchange, transaction_type, quantity, price, traded_on, order_id, trade_id";
/** Supabase answers at most 1,000 rows per request, so read in pages of that size. */
const PAGE = 1000;

/** True when an error means migration 0009 hasn't been applied yet. */
export const missingTable = (message: string) => /stock_trades/.test(message);

/** Save imported trades. Trades already saved (same key) are left alone; returns how many were new. */
export async function saveTrades(userId: string, trades: StockTrade[]) {
  if (!trades.length) return 0;
  const client = db();
  if (!client) throw new Error("database not configured");
  let added = 0;
  for (let start = 0; start < trades.length; start += 500) {
    const rows = trades.slice(start, start + 500).map((trade) => ({ user_id: userId, broker: "zerodha", source: "import", ...trade }));
    const { data, error } = await client.from("stock_trades").upsert(rows, { onConflict: "user_id,trade_key", ignoreDuplicates: true }).select("trade_key");
    if (error) throw new Error(error.message);
    added += data?.length ?? 0;
  }
  return added;
}

/** Every saved equity trade for one user, oldest first. */
export async function loadTrades(userId: string): Promise<StockTrade[]> {
  const client = db()!;
  const trades: StockTrade[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from("stock_trades").select(COLUMNS).eq("user_id", userId).order("traded_on", { ascending: true }).order("trade_key", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    // A date column can come back as a timestamp depending on the driver; the logic compares YYYY-MM-DD strings.
    trades.push(...((data ?? []) as StockTrade[]).map((trade) => ({ ...trade, traded_on: String(trade.traded_on).slice(0, 10) })));
    if (!data || data.length < PAGE) break;
  }
  return trades;
}

/**
 * Stock numbers for the shared Finance tax view, for one financial year:
 * realised short- and long-term gains from imported trades and unrealised
 * gains split by holding period, priced from the latest saved snapshot.
 */
export async function stockTaxForYear(userId: string, fy: string) {
  const [trades, snapshot] = await Promise.all([loadTrades(userId), lastSnapshot(userId)]);
  const prices = Object.fromEntries((snapshot?.stocks ?? []).map((stock) => [plainSymbol(stock.symbol), stock.lastPrice]));
  return { asOf: snapshot?.asOf ?? null, trades: trades.length, ...stockTaxNumbers(buildLedgers(trades), prices, fy, todayISO()) };
}
