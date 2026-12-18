import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { isMonth } from "@/lib/budget";
import { loadMonth, saveMonth } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

const amountOrNull = (value: unknown) => (value === null || value === "" ? null : typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e10 ? Math.round(value * 100) / 100 : undefined);

/**
 * PUT /api/budget/month {month, salary?, openingBalance?, paid?: {id, paid}}:
 * the month's salary and opening balance entered by hand (null goes back to
 * what the statement says), and ticking an item or extra off by hand.
 */
export async function PUT(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (!isMonth(body?.month)) return NextResponse.json({ error: "Send a month like 2026-12." }, { status: 400 });
  try {
    const monthRow = await loadMonth(user.email, body.month);
    if ("salary" in body) {
      const salary = amountOrNull(body.salary);
      if (salary === undefined || (salary != null && salary < 0)) return NextResponse.json({ error: "Salary must be 0 or more, or null." }, { status: 400 });
      monthRow.salary = salary;
    }
    if ("openingBalance" in body) {
      const openingBalance = amountOrNull(body.openingBalance);
      if (openingBalance === undefined) return NextResponse.json({ error: "Opening balance must be a number, or null." }, { status: 400 });
      monthRow.openingBalance = openingBalance;
    }
    if (body.paid && typeof body.paid.id === "string" && body.paid.id.length <= 40) {
      const others = monthRow.paidByHand.filter((id) => id !== body.paid.id);
      monthRow.paidByHand = body.paid.paid ? [...others, body.paid.id] : others;
    }
    await saveMonth(user.email, monthRow);
    return NextResponse.json({ ok: true, month: monthRow });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
