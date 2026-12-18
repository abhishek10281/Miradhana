import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { parseHoldingsCsv } from "@/lib/holdingsCsv";
import { maybeSnapshot } from "@/lib/portfolioDb";

export const dynamic = "force-dynamic";

/** Largest CSV accepted. */
const MAX_BODY_BYTES = 1_000_000;

/**
 * POST /api/portfolio/import: the manual data source. Body `{ csv }`, a
 * holdings CSV (columns in src/lib/holdingsCsv.ts). The file is the whole
 * portfolio: it's saved as a new snapshot when anything changed, so holdings
 * left out count as sold. Answers `{ saved, reasons, funds, stocks, problems }`;
 * 400 when no row could be read. Off (404) unless the `manual` data source is on.
 */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user.error) return user.error;
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "File too large." }, { status: 413 });
  let csv = "";
  try {
    csv = String((JSON.parse(text) as { csv?: unknown }).csv ?? "");
  } catch {
    return NextResponse.json({ error: "Body must be JSON: { csv }." }, { status: 400 });
  }
  const parsed = parseHoldingsCsv(csv);
  if (!parsed.funds.length && !parsed.stocks.length) return NextResponse.json({ error: parsed.problems[0] ?? "No holdings in the file.", problems: parsed.problems }, { status: 400 });
  try {
    const result = await maybeSnapshot(user.email, new Date(), parsed.funds, parsed.stocks, parsed.sips, "manual");
    return NextResponse.json({ saved: result.saved, reasons: result.reasons, funds: parsed.funds.length, stocks: parsed.stocks.length, problems: parsed.problems });
  } catch {
    return NextResponse.json({ error: "Couldn't save the holdings. Try again." }, { status: 502 });
  }
}
