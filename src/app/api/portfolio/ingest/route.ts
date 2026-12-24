import { NextResponse, type NextRequest } from "next/server";
import { mapFunds, mapStocks } from "@/lib/kite";
import { parseIngest } from "@/lib/kiteSync";
import { SYNC_TOKEN_TABLE, syncTokenUser } from "@/lib/kiteSyncAuth";
import { categoryOverrides } from "@/lib/portfolioDb";
import { saveConsolidated } from "@/lib/brokerSync";
import { markTokenUsed } from "@/lib/personalTokens";
import { asPerson } from "@/lib/requestPerson";

export const dynamic = "force-dynamic";

/** Largest request body accepted. */
const MAX_BODY_BYTES = 1_000_000;

/**
 * POST /api/portfolio/ingest: holdings pulled from Kite by the kite-sync agent
 * or a script, saved as a snapshot only when something changed (holdings,
 * units, money invested, or the value on a new day). No session: the person's
 * Kite sync token goes in the `Authorization: Bearer` header (never the URL).
 * Body: `{ fundHoldings: [...], stockHoldings: [...] }` exactly as Kite returns
 * them. They replace the Zerodha holdings; other brokers' holdings stay.
 * Answers `{ saved, reasons }`; `saved: false` means nothing changed and
 * nothing was written.
 */
export async function POST(request: NextRequest) {
  const access = await syncTokenUser(request);
  if (access.response) return access.response;
  return asPerson(access.email, () => save(request, access.email));
}

/** Reads the body and saves it for the token's owner. */
async function save(request: NextRequest, email: string) {
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Body too large." }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const parsed = parseIngest(body);
  if (parsed.error !== undefined) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const funds = mapFunds(parsed.fundHoldings, await categoryOverrides(email));
    const stocks = mapStocks(parsed.stockHoldings);
    // No SIP list here (Kite MCP doesn't give one), so SIPs aren't compared or changed.
    const result = await saveConsolidated(email, { reads: [{ broker: "zerodha", funds, stocks }], sips: null });
    if (result.saved) await markTokenUsed(SYNC_TOKEN_TABLE, email);
    return NextResponse.json({ saved: result.saved, reasons: result.reasons, funds: funds.length, stocks: stocks.length });
  } catch {
    return NextResponse.json({ error: "Couldn't save the snapshot. Try again." }, { status: 502 });
  }
}
