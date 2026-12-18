import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { cleanTransaction, isBudgetCategory, type BudgetTransaction } from "@/lib/budget";
import { deleteTransaction, loadRules, loadTransaction, saveRule, saveTransactions, updateTransaction } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

const failed = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });

/**
 * POST /api/budget/transactions {transactions: [...]}: statement lines parsed
 * in the browser (up to 5,000). Each line is checked again and categorised
 * with the person's rules; lines already saved are left alone. Returns
 * `{imported, duplicates, skipped}`.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  const rows: unknown[] = Array.isArray(body?.transactions) ? body.transactions : [];
  if (!rows.length) return NextResponse.json({ error: "No transactions in the request." }, { status: 400 });
  if (rows.length > 5000) return NextResponse.json({ error: "Import up to 5,000 lines at a time (a few months)." }, { status: 413 });
  try {
    const rules = await loadRules(user.email);
    const clean = rows.map((row) => cleanTransaction(row, rules)).filter((row): row is BudgetTransaction => row != null);
    const unique = [...new Map(clean.map((row) => [row.key, row])).values()];
    const imported = await saveTransactions(user.email, unique);
    return NextResponse.json({ imported, duplicates: unique.length - imported, skipped: rows.length - clean.length });
  } catch (error) {
    return failed(error);
  }
}

/**
 * PATCH /api/budget/transactions {key, category?, itemId?, remember?}: corrects
 * a line's category or ties it to a recurring item (null unties it). With
 * `remember: true` the category becomes a rule for the merchant and is
 * applied to every saved line from it and to future imports.
 */
export async function PATCH(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (typeof body?.key !== "string") return NextResponse.json({ error: "Send the transaction's key." }, { status: 400 });
  if ("category" in body && !isBudgetCategory(body.category)) return NextResponse.json({ error: "Unknown category." }, { status: 400 });
  if ("itemId" in body && body.itemId !== null && (typeof body.itemId !== "string" || body.itemId.length > 40)) return NextResponse.json({ error: "itemId must be an item id or null." }, { status: 400 });
  try {
    const transaction = await loadTransaction(user.email, body.key);
    if (!transaction) return NextResponse.json({ error: "No transaction with that key." }, { status: 404 });
    const patch: Parameters<typeof updateTransaction>[2] = {};
    if ("category" in body) patch.category = body.category;
    if ("itemId" in body) patch.item_id = body.itemId;
    if (Object.keys(patch).length) await updateTransaction(user.email, body.key, patch);
    let updated = 1;
    if (body.remember && "category" in body) updated = await saveRule(user.email, { pattern: transaction.merchant.toLowerCase(), category: body.category }, transaction.merchant);
    return NextResponse.json({ ok: true, updated });
  } catch (error) {
    return failed(error);
  }
}

/** DELETE /api/budget/transactions?key=…: removes one line (for a wrong or duplicate import). */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const key = request.nextUrl.searchParams.get("key");
  if (!key) return NextResponse.json({ error: "Send ?key=" }, { status: 400 });
  try {
    await deleteTransaction(user.email, key);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
