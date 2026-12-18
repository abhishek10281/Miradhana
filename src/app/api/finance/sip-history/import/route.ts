import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { saveOrders } from "@/lib/mfOrdersDb";
import type { MfOrder } from "@/lib/sipHistory";

export const dynamic = "force-dynamic";

const ok = (order: Partial<MfOrder>) =>
  typeof order.order_key === "string" &&
  order.order_key.length <= 80 &&
  (order.transaction_type === "BUY" || order.transaction_type === "SELL") &&
  typeof order.amount === "number" &&
  order.amount > 0 &&
  order.amount < 1e9 &&
  typeof order.traded_on === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(order.traded_on);

/**
 * POST /api/finance/sip-history/import { orders }: rows parsed in the browser
 * from a Zerodha Console mutual fund tradebook. Rows already captured from
 * Kite (same order id) are left as they are.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  const body = await request.json().catch(() => null);
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const rows: Partial<MfOrder>[] = Array.isArray(body?.orders) ? body.orders : [];
  if (!rows.length) return NextResponse.json({ error: "No orders in the request." }, { status: 400 });
  if (rows.length > 20000) return NextResponse.json({ error: "Import one financial year at a time." }, { status: 413 });
  const clean: MfOrder[] = rows.filter(ok).map((row) => ({
    order_key: row.order_key!,
    source: "import",
    fund_id: typeof row.fund_id === "string" ? row.fund_id.slice(0, 40) : null,
    fund: typeof row.fund === "string" ? row.fund.slice(0, 200) : null,
    transaction_type: row.transaction_type!,
    is_sip: null,
    status: "COMPLETE",
    amount: row.amount!,
    units: typeof row.units === "number" ? row.units : null,
    nav: typeof row.nav === "number" ? row.nav : null,
    traded_on: row.traded_on!,
  }));
  try {
    await saveOrders(user.email, clean);
    return NextResponse.json({ imported: clean.length, skipped: rows.length - clean.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ error: /mf_orders/.test(message) ? "Run migration 0003_mf_orders.sql first." : message }, { status: 502 });
  }
}
