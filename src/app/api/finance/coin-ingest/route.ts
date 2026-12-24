import { NextResponse, type NextRequest } from "next/server";
import { SYNC_TOKEN_TABLE, syncTokenUser } from "@/lib/kiteSyncAuth";
import { saveTransactions } from "@/lib/mfPlansDb";
import { MAX_TRANSACTION_BYTES, missingPlanTables, parseTransactions } from "@/lib/mfWithdrawals";
import { markTokenUsed } from "@/lib/personalTokens";
import { asPerson } from "@/lib/requestPerson";

export const dynamic = "force-dynamic";

/**
 * POST /api/finance/coin-ingest: redemptions and switches (SWP and STP
 * instalments) that a Claude session read, read-only, from Zerodha Coin's
 * order history in the owner's browser. No session: the person's Kite sync
 * token goes in the `Authorization: Bearer` header. Body `{ transactions:
 * [{ order_id, date, fund, fund_id?, type, amount, units?, nav?, status? }] }`
 * (at most 2,000 rows and 1 MB). Purchases and failed or cancelled orders are
 * skipped; rows already saved as they are write nothing. Answers
 * `{ written, unchanged, skipped }`. Nothing is written to files.
 */
export async function POST(request: NextRequest) {
  const access = await syncTokenUser(request);
  if (access.response) return access.response;
  return asPerson(access.email, () => save(request, access.email));
}

/** Reads the body and saves it for the token's owner. */
async function save(request: NextRequest, email: string) {
  const text = await request.text().catch(() => "");
  if (Buffer.byteLength(text) > MAX_TRANSACTION_BYTES) return NextResponse.json({ error: "Body too large." }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const parsed = parseTransactions(body, "coin");
  if (parsed.error !== undefined) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const result = await saveTransactions(email, parsed.transactions);
    if (result.written) await markTokenUsed(SYNC_TOKEN_TABLE, email);
    return NextResponse.json({ ...result, skipped: parsed.skipped });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    if (missingPlanTables(message)) return NextResponse.json({ error: "Miradhana needs migration 0009_mf_swp_stp.sql before it can record Coin transactions." }, { status: 409 });
    return NextResponse.json({ error: "Couldn't save the transactions. Try again." }, { status: 502 });
  }
}
