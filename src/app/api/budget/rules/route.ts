import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { deleteRule } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

/** DELETE /api/budget/rules?pattern=…: forgets a saved category rule (lines keep the category they have). */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const pattern = request.nextUrl.searchParams.get("pattern");
  if (!pattern) return NextResponse.json({ error: "Send ?pattern=" }, { status: 400 });
  try {
    await deleteRule(user.email, pattern);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
