import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { auditLimit } from "@/lib/audit";
import { listAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/**
 * GET /api/audit?limit=100: recent activity, newest first. Owners see
 * everyone's events (or only their own with `?mine=1`); everyone else sees
 * only their own.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser({ database: "optional" });
  if (user.error) return user.error;
  const everyone = user.owner && request.nextUrl.searchParams.get("mine") !== "1";
  const result = await listAudit(user.email, everyone, auditLimit(request.nextUrl.searchParams.get("limit")));
  return NextResponse.json({ ...result, everyone });
}
