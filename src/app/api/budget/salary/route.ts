import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { isMonth, monthKey } from "@/lib/budget";
import { deleteSalary, saveSalary } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

const failed = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });

/**
 * PUT /api/budget/salary {amount, fromMonth?, creditDay?}: the fixed monthly
 * salary from a month (default: this month) onward, until the next change.
 * Earlier months keep the salary they had; a change already set for a later
 * month stays. Needs migration 0008_budget_setup.sql (502 with a hint before).
 */
export async function PUT(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  const amount = body?.amount;
  const fromMonth = body?.fromMonth ?? monthKey(new Date());
  const creditDay = body?.creditDay == null || body.creditDay === "" ? null : Number(body.creditDay);
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount >= 1e10 || !isMonth(fromMonth) || (creditDay !== null && !(Number.isInteger(creditDay) && creditDay >= 1 && creditDay <= 31))) {
    return NextResponse.json({ error: "Send an amount of 0 or more, a fromMonth like 2026-12, and a credit day from 1 to 31 if any." }, { status: 400 });
  }
  try {
    await saveSalary(user.email, { fromMonth, amount: Math.round(amount * 100) / 100, creditDay });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}

/** DELETE /api/budget/salary?fromMonth=2027-04: removes the salary change made from that month (the earlier salary carries on). */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const fromMonth = request.nextUrl.searchParams.get("fromMonth");
  if (!isMonth(fromMonth)) return NextResponse.json({ error: "Send ?fromMonth=2026-12" }, { status: 400 });
  try {
    await deleteSalary(user.email, fromMonth);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
