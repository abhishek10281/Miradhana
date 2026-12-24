import { NextResponse, type NextRequest } from "next/server";
import { requireOwner, requireUser } from "@/lib/apiAuth";
import { cleanClientReport } from "@/lib/errorReports";
import { listErrorReports, saveErrorReport } from "@/lib/errorReportsDb";

export const dynamic = "force-dynamic";

/**
 * POST /api/errors: the browser reports an error it caught. Body
 * `{ kind: "boundary" | "window" | "promise", message, path?, digest? }`.
 * The message is scrubbed of emails, long numbers and tokens, and no user id
 * is stored. Always answers 202 so reporting never causes another error.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser({ database: "optional" });
  if (user.error) return user.error;
  const text = await request.text().catch(() => "");
  if (text.length > 8000) return NextResponse.json({ accepted: false }, { status: 202 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // ignored below
  }
  const report = cleanClientReport(body);
  const saved = report ? await saveErrorReport(report, user.email) : false;
  return NextResponse.json({ accepted: saved }, { status: 202 });
}

/** GET /api/errors (owners only): the 50 most recent error reports, newest first. */
export async function GET() {
  const user = await requireOwner();
  if (user.error) return user.error;
  return NextResponse.json(await listErrorReports(50));
}
