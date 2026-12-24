import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { dbConfigured } from "@/lib/db";
import { HISTORY_COLUMNS, HOLDING_COLUMNS, exportFileName, exportFormat, toCsv } from "@/lib/account";
import { exportAccount, latestHoldings, moneyHistory } from "@/lib/accountDb";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/**
 * GET /api/account/export?format=json|holdings|history: a download of the
 * signed-in person's data. `json` (default) is everything in every table
 * (secrets and Kite tokens left out); `holdings` is the latest snapshot's
 * holdings as CSV; `history` is the money in/out log as CSV.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  const format = exportFormat(request.nextUrl.searchParams.get("format"));
  if (!format) return NextResponse.json({ error: "format must be json, holdings or history" }, { status: 400 });
  if (!dbConfigured()) return NextResponse.json({ error: "database not configured" }, { status: 503 });
  const headers = { "content-disposition": `attachment; filename="${exportFileName(format, new Date())}"`, "cache-control": "no-store" };
  let body: string;
  try {
    if (format === "json") body = JSON.stringify(await exportAccount(user.email), null, 2);
    else if (format === "holdings") body = toCsv(await latestHoldings(user.email), HOLDING_COLUMNS);
    else body = toCsv(await moneyHistory(user.email), HISTORY_COLUMNS);
  } catch (error) {
    // Half an export would look like all there is.
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read your data." }, { status: 502 });
  }
  await recordAudit(user.email, "data_exported", { detail: { format } });
  return new NextResponse(body, { headers: { ...headers, "content-type": format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8" } });
}
