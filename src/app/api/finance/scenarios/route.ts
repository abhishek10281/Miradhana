import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { financeScenarios } from "@/lib/financeDb";

export const dynamic = "force-dynamic";

/** GET /api/finance/scenarios: saved simulator scenarios compared, worked out from the database. */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  try {
    return NextResponse.json({ configured: true, ...(await financeScenarios(user.email)) });
  } catch (error) {
    return NextResponse.json({ configured: true, error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
