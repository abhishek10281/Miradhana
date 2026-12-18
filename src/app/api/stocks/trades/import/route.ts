import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { missingTable, saveTrades } from "@/lib/stockTradesDb";
import { plainSymbol, type StockTrade } from "@/lib/stockTrades";

export const dynamic = "force-dynamic";

const text = (value: unknown, length: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, length) : null);

const valid = (trade: Partial<StockTrade>) =>
  typeof trade.trade_key === "string" &&
  trade.trade_key.length > 0 &&
  trade.trade_key.length <= 120 &&
  typeof trade.symbol === "string" &&
  /^[A-Za-z0-9&._-]{1,40}$/.test(trade.symbol.trim()) &&
  (trade.transaction_type === "BUY" || trade.transaction_type === "SELL") &&
  typeof trade.quantity === "number" &&
  trade.quantity > 0 &&
  trade.quantity < 1e8 &&
  typeof trade.price === "number" &&
  trade.price > 0 &&
  trade.price < 1e7 &&
  typeof trade.traded_on === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(trade.traded_on);

/**
 * POST /api/stocks/trades/import { trades }: equity trades parsed in the
 * browser from a Zerodha Console tradebook. Trades already saved (same key)
 * are left as they are, so importing a file twice changes nothing.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  const rows: Partial<StockTrade>[] = Array.isArray(body?.trades) ? body.trades : [];
  if (!rows.length) return NextResponse.json({ error: "No trades in the request." }, { status: 400 });
  if (rows.length > 20000) return NextResponse.json({ error: "Import one financial year at a time." }, { status: 413 });
  const clean: StockTrade[] = rows.filter(valid).map((row) => ({
    trade_key: row.trade_key!,
    symbol: plainSymbol(row.symbol!),
    isin: text(row.isin, 20),
    exchange: text(row.exchange, 10),
    transaction_type: row.transaction_type!,
    quantity: row.quantity!,
    price: row.price!,
    traded_on: row.traded_on!,
    order_id: text(row.order_id, 40),
    trade_id: text(row.trade_id, 40),
  }));
  try {
    const added = await saveTrades(user.email, clean);
    return NextResponse.json({ imported: added, alreadySaved: clean.length - added, skipped: rows.length - clean.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ error: missingTable(message) ? "Run migration 0006_stock_trades.sql first." : message }, { status: 502 });
  }
}
