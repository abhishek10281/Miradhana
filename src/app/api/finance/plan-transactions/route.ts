import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { deleteTransaction, saveTransactions } from "@/lib/mfPlansDb";
import { MAX_TRANSACTION_BYTES, missingPlanTables, parseTransactions } from "@/lib/mfWithdrawals";

export const dynamic = "force-dynamic";

/** The answer for a database error: "run migration 0009" or a 502. */
function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "failed";
  return NextResponse.json({ error: missingPlanTables(message) ? "Run migration 0009_mf_swp_stp.sql first." : message }, { status: missingPlanTables(message) ? 409 : 502 });
}

/**
 * POST /api/finance/plan-transactions: redemptions and switches typed in or
 * pasted as a table on Insights. Body `{ source: "manual" | "paste",
 * transactions: [...] }` (rows as for the Coin ingest). Saves only new or
 * changed rows; answers `{ written, unchanged, skipped }`.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false, error: "Recording needs the database." }, { status: 503 });
  const text = await request.text().catch(() => "");
  if (Buffer.byteLength(text) > MAX_TRANSACTION_BYTES) return NextResponse.json({ error: "Body too large." }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const source = (body as Record<string, unknown> | null)?.source === "paste" ? "paste" : "manual";
  const parsed = parseTransactions(body, source);
  if (parsed.error !== undefined) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const result = await saveTransactions(user.email, parsed.transactions);
    return NextResponse.json({ ...result, skipped: parsed.skipped });
  } catch (error) {
    return failure(error);
  }
}

/** DELETE /api/finance/plan-transactions?order_id=&kind=: remove a row that was typed in or pasted (Coin rows can't be removed here). */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const orderId = request.nextUrl.searchParams.get("order_id");
  const kind = request.nextUrl.searchParams.get("kind");
  if (!orderId || !kind) return NextResponse.json({ error: "order_id and kind are required" }, { status: 400 });
  try {
    const deleted = await deleteTransaction(user.email, orderId, kind);
    return NextResponse.json({ deleted });
  } catch (error) {
    return failure(error);
  }
}
