import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { loadTrades, missingTable } from "@/lib/stockTradesDb";

export const dynamic = "force-dynamic";

/**
 * GET /api/stocks/trades: every imported equity trade for the signed-in
 * user, oldest first, with the date range they cover. The browser works out
 * lots, realised gains and returns from these with today's Kite prices.
 */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  try {
    const trades = await loadTrades(user.email);
    return NextResponse.json({ configured: true, trades, coverage: { count: trades.length, first: trades[0]?.traded_on ?? null, last: trades.at(-1)?.traded_on ?? null } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ configured: true, error: missingTable(message) ? "Run migration 0006_stock_trades.sql first." : message }, { status: 502 });
  }
}
