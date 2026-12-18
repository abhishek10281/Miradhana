import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { isMonth, monthKey, monthsToShow, spendingPatterns, summariseMonth, summariseSetup } from "@/lib/budget";
import { loadBudget } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

/**
 * GET /api/budget?month=2026-12: the month's setup (fixed salary, fixed costs
 * by group, what's left after them), the month's budget (salary baseline, opening
 * balance, planned vs actual, extras, spent, saved, left, share of salary
 * against last month and the 3-month average), spending patterns, the
 * month's transactions, recurring items for editing, category rules and the
 * months that have data. Defaults to the current month.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const today = new Date();
  const month = request.nextUrl.searchParams.get("month") ?? monthKey(today);
  if (!isMonth(month)) return NextResponse.json({ error: "month must look like 2026-12" }, { status: 400 });
  try {
    const { data, dataMonths, setupReady } = await loadBudget(user.email, month);
    const summary = summariseMonth(data, month, today);
    return NextResponse.json({
      configured: true,
      month,
      months: monthsToShow(dataMonths, today),
      summary,
      setup: summariseSetup(data.items, data.salaries, month, summary.salary?.amount ?? null),
      setupReady,
      salaries: data.salaries,
      patterns: spendingPatterns(data, month, today),
      transactions: data.transactions.filter((transaction) => transaction.date.startsWith(month)),
      items: data.items,
      rules: data.rules,
    });
  } catch (error) {
    return NextResponse.json({ configured: true, error: error instanceof Error ? error.message : "failed" }, { status: 502 });
  }
}
