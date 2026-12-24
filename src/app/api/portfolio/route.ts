import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import type { PortfolioPayload } from "@/lib/portfolioData";
import { syncBrokers } from "@/lib/brokerSync";
import { lastSnapshot } from "@/lib/portfolioDb";

export const dynamic = "force-dynamic";

/**
 * The signed-in user's consolidated portfolio across brokers, fresh on every
 * call from each broker that can be read now: Zerodha through their own Kite
 * Connect app when they have one (includes SIPs), otherwise Kite quick connect
 * (Kite MCP), and each MCP broker they connected in Settings → Brokers (Groww).
 * Brokers that can't be read now (signed out, slow, or uploads) keep their
 * last saved holdings. Every fund and stock lists its broker parts
 * (`brokers`). A read is written to the database only when something changed
 * (holdings, units, money invested, SIPs, or the value on a new day; see
 * src/lib/snapshotChanges.ts). With nothing to read, it returns the last
 * saved snapshot (demo data, a manual import, or the last read). A database
 * that can't be reached is a 502 with why, never an empty portfolio.
 */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  try {
    return await consolidated(user.email);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't load your portfolio." }, { status: 502 });
  }
}

async function consolidated(email: string): Promise<NextResponse> {
  const sync = await syncBrokers(email);
  if (sync.live) {
    return NextResponse.json({ source: "live", via: sync.via, asOf: new Date().toISOString(), kite: sync.kite, kiteMessage: sync.kiteMessage, funds: sync.funds, stocks: sync.stocks, sips: sync.sips, liveBrokers: sync.liveBrokers } satisfies PortfolioPayload);
  }
  const saved = await lastSnapshot(email);
  if (!saved) return NextResponse.json({ source: "none", asOf: null, kite: sync.kite, kiteMessage: sync.kiteMessage, funds: [], stocks: [], sips: {} } satisfies PortfolioPayload);
  return NextResponse.json({ ...saved, kite: sync.kite, kiteMessage: sync.kiteMessage } satisfies PortfolioPayload);
}
