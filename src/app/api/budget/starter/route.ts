import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { isMonth, monthKey, starterPlan } from "@/lib/budget";
import { applyStarterPlan, loadItems } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

/**
 * POST /api/budget/starter {month?}: adds the suggested fixed costs the
 * person doesn't have yet (Home: Rent, Home loan EMI, Maintenance; Family:
 * Parents; Utilities: Cook, Wi-Fi, Electricity, Gas, Water, Mobile;
 * Subscriptions; Insurance), from `month` (default: this month), with no
 * amounts. Their own items stay; a lone Rent moves under Home. Returns
 * `{added}`.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const month = body?.month ?? monthKey(new Date());
  if (!isMonth(month)) return NextResponse.json({ error: "month must look like 2026-12" }, { status: 400 });
  try {
    const items = await loadItems(user.email, month);
    const added = await applyStarterPlan(user.email, starterPlan(items, month));
    return NextResponse.json({ added });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
