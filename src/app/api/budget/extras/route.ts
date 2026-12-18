import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { isBudgetCategory, isMonth } from "@/lib/budget";
import { addExtra, deleteExtra } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

const failed = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });

/** POST /api/budget/extras {month, name, category, amount}: adds an extra for one month only. */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  const amount = Number(body?.amount);
  if (!isMonth(body?.month) || !name || !isBudgetCategory(body?.category) || !Number.isFinite(amount) || amount <= 0 || amount >= 1e9) {
    return NextResponse.json({ error: "Send a month like 2026-12, a name, a category and an amount above 0." }, { status: 400 });
  }
  const id = randomUUID().slice(0, 12);
  try {
    await addExtra(user.email, { id, month: body.month, name, category: body.category, amount: Math.round(amount * 100) / 100 });
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return failed(error);
  }
}

/** DELETE /api/budget/extras?id=…: removes an extra. */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Send ?id=" }, { status: 400 });
  try {
    await deleteExtra(user.email, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
