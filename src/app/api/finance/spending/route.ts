import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { financeSpending } from "@/lib/financeDb";

export const dynamic = "force-dynamic";

/** GET /api/finance/spending: monthly spending totals by category and savings rate, worked out from the database. */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  try {
    return NextResponse.json({ configured: true, ...(await financeSpending(user.email)) });
  } catch (error) {
    return NextResponse.json({ configured: true, error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
