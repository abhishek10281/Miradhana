import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { fyOf } from "@/lib/insights";
import { missingTable, stockTaxForYear } from "@/lib/stockTradesDb";

export const dynamic = "force-dynamic";

/**
 * GET /api/stocks/tax?fy=2026-27: stock numbers for the Finance tax view.
 * Realised short- and long-term gains and intraday results from imported
 * trades (FIFO), and unrealised gains of shares held today split by holding
 * period, at the latest saved prices. The ₹1.25 L long-term allowance is
 * shared with funds, so it isn't applied here.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const fy = request.nextUrl.searchParams.get("fy") ?? fyOf();
  if (!/^\d{4}-\d{2}$/.test(fy)) return NextResponse.json({ error: "fy must look like 2026-27" }, { status: 400 });
  try {
    return NextResponse.json({ configured: true, ...(await stockTaxForYear(user.email, fy)) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ configured: true, error: missingTable(message) ? "Run migration 0006_stock_trades.sql first." : message }, { status: 502 });
  }
}
