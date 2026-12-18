import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { trackedHoldings } from "@/lib/returnsDb";

export const dynamic = "force-dynamic";

/** GET /api/finance/returns: per-holding cash flows since tracking began (see src/lib/returnsDb.ts). */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false });
  try {
    return NextResponse.json({ configured: true, ...(await trackedHoldings(user.email)) });
  } catch (error) {
    return NextResponse.json({ configured: true, error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
