import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { financeInsights } from "@/lib/financeDb";

export const dynamic = "force-dynamic";

/** GET /api/finance/insights: returns since tracking, rebalancing, FIRE, tax view and SIP checks, worked out from the database. */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  try {
    return NextResponse.json({ configured: true, ...(await financeInsights(user.email)) });
  } catch (error) {
    return NextResponse.json({ configured: true, error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
