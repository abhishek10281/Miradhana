import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { loadAllOrders } from "@/lib/mfOrdersDb";
import { inferredDebitDays } from "@/lib/planning";

export const dynamic = "force-dynamic";

/**
 * GET /api/finance/lots: every saved mutual fund order (buys and sells, oldest
 * first) and each fund's SIP debit day guessed from its first SIP order. The
 * browser turns these into purchase lots for the ELSS lock-in and exit-load
 * check (src/lib/planning.ts).
 */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  try {
    const orders = await loadAllOrders(user.email);
    return NextResponse.json({ configured: true, orders, debitDays: inferredDebitDays(orders) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ configured: true, error: /mf_orders/.test(message) ? "Run migration 0003_mf_orders.sql first." : message }, { status: 502 });
  }
}
