import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { deletePlan, loadPlans, loadTransactions, savePlan } from "@/lib/mfPlansDb";
import { missingPlanTables, parsePlanInput } from "@/lib/mfWithdrawals";
import { newId } from "@/lib/format";

export const dynamic = "force-dynamic";

/** The migration that creates the plan tables. */
const MIGRATION = "0009_mf_swp_stp.sql";

/** The answer for a database error: "needs migration 0009" (200, so the page shows it calmly) or a 502. */
function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "failed";
  if (missingPlanTables(message)) return NextResponse.json({ configured: true, needsMigration: MIGRATION, plans: [], transactions: [] });
  return NextResponse.json({ configured: true, error: message }, { status: 502 });
}

/** The signed-in person, or the answer to send when they can't use plans. */
async function guard() {
  const user = await requireUser();
  if (user.error) return { response: user.error };
  if (!dbConfigured()) return { response: NextResponse.json({ configured: false, plans: [], transactions: [] }) };
  return { email: user.email };
}

/**
 * GET /api/finance/mf-plans: the signed-in person's SWP and STP plans and every
 * recorded redemption and switch (newest first). Answers `needsMigration`
 * instead of failing when migration 0009 hasn't been applied.
 */
export async function GET() {
  const access = await guard();
  if (access.response) return access.response;
  try {
    const [plans, transactions] = await Promise.all([loadPlans(access.email), loadTransactions(access.email)]);
    return NextResponse.json({ configured: true, plans, transactions });
  } catch (error) {
    return failure(error);
  }
}

/** POST /api/finance/mf-plans: add a plan (body as in `parsePlanInput`), or replace one when `id` is given. Answers `{ plan }`. */
export async function POST(request: NextRequest) {
  const access = await guard();
  if (access.response) return access.response;
  const body = await request.json().catch(() => null);
  const parsed = parsePlanInput(body);
  if (parsed.error !== undefined) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const requestedId = (body as Record<string, unknown>).id;
  const plan = { id: typeof requestedId === "string" && /^[a-z0-9-]{1,40}$/i.test(requestedId) ? requestedId : `plan-${newId()}`, ...parsed.plan };
  try {
    await savePlan(access.email, plan);
    return NextResponse.json({ plan });
  } catch (error) {
    return failure(error);
  }
}

/** DELETE /api/finance/mf-plans?id=: remove a plan; its recorded transactions stay. */
export async function DELETE(request: NextRequest) {
  const access = await guard();
  if (access.response) return access.response;
  const planId = request.nextUrl.searchParams.get("id");
  if (!planId) return NextResponse.json({ error: "id is required" }, { status: 400 });
  try {
    await deletePlan(access.email, planId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return failure(error);
  }
}
