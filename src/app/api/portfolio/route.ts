import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { KiteError, fetchMfOrders, fetchPortfolio, mapFunds, mapSips, mapStocks } from "@/lib/kite";
import { saveOrders } from "@/lib/mfOrdersDb";
import { clearSession, getKite, markSynced, tokenValid } from "@/lib/kiteStore";
import { McpError, fetchPortfolioViaMcp } from "@/lib/kiteMcp";
import { clearMcp, getMcp, markMcpSynced, mcpValid } from "@/lib/kiteMcpStore";
import type { PortfolioPayload } from "@/lib/portfolioData";
import { enabledDataSources } from "@/lib/config";
import { categoryOverrides, knownSips, lastSnapshot, maybeSnapshot } from "@/lib/portfolioDb";

export const dynamic = "force-dynamic";

/**
 * The signed-in user's portfolio, fresh from Kite on every call while today's
 * Kite session is valid: through their own Kite Connect app when they have one
 * (includes SIPs), otherwise through Kite quick connect (Kite MCP; funds and
 * stocks, with SIPs kept from the last app sync). A fetch is written to the
 * database only when something changed (holdings, units, money invested, SIPs,
 * or the value on a new day; see src/lib/snapshotChanges.ts), and so is the
 * "last change saved" time in Settings.
 * Without a valid session, or with the Kite data sources off, it returns the
 * last saved snapshot (demo data, a manual import, or the last Kite fetch).
 */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  const empty: PortfolioPayload = { source: "none", asOf: null, kite: "unavailable", funds: [], stocks: [], sips: {} };
  const sources = enabledDataSources();

  // "unavailable" when neither Kite data source is on: the numbers come from demo data or manual imports.
  let kite: PortfolioPayload["kite"] = sources.includes("kite") || sources.includes("kite-mcp") ? "no-keys" : "unavailable";
  let kiteMessage: string | undefined;
  const kiteApp = sources.includes("kite") ? await getKite(user.email).catch(() => null) : null;
  if (kiteApp && !tokenValid(kiteApp)) kite = "expired";

  if (kiteApp && tokenValid(kiteApp)) {
    try {
      const raw = await fetchPortfolio(kiteApp.apiKey, kiteApp.token!);
      const overrides = await categoryOverrides(user.email);
      const funds = mapFunds(raw.fundHoldings, overrides);
      const stocks = mapStocks(raw.stockHoldings);
      const sips = mapSips(raw.sips);
      const now = new Date();
      const snapshot = await maybeSnapshot(user.email, now, funds, stocks, sips);
      // Kite only lists the last 7 days of fund orders: keep each new or changed one for SIP history.
      const ordersWritten = await fetchMfOrders(kiteApp.apiKey, kiteApp.token!)
        .then((result) => saveOrders(user.email, result))
        .catch(() => 0);
      if (snapshot.saved || ordersWritten) await markSynced(user.email);
      return NextResponse.json({ source: "live", via: "app", asOf: now.toISOString(), kite: "live", funds, stocks, sips } satisfies PortfolioPayload);
    } catch (error) {
      if (error instanceof KiteError && error.needsLogin) {
        await clearSession(user.email);
        kite = "expired";
      } else {
        kite = "error";
        kiteMessage = error instanceof Error ? error.message : "Kite didn't respond";
      }
    }
  }

  {
    const mcp = sources.includes("kite-mcp") ? await getMcp(user.email).catch(() => null) : null;
    if (mcp && !mcpValid(mcp) && kite !== "error") kite = "expired";
    if (mcp && mcpValid(mcp)) {
      try {
        const raw = await fetchPortfolioViaMcp(mcp.token!);
        const overrides = await categoryOverrides(user.email);
        const funds = mapFunds(raw.fundHoldings, overrides);
        const stocks = mapStocks(raw.stockHoldings);
        const now = new Date();
        // Kite MCP has no SIP list: snapshot without SIPs (so none look cancelled) and show the last known ones.
        const snapshot = await maybeSnapshot(user.email, now, funds, stocks, null);
        const kiteUserName = raw.profile.user_name ?? raw.profile.user_shortname;
        const profileChanged = mcp.kiteUserId !== raw.profile.user_id || mcp.kiteUserName !== kiteUserName;
        if (snapshot.saved || profileChanged) await markMcpSynced(user.email, raw.profile.user_id, kiteUserName);
        const sips = await knownSips(user.email);
        return NextResponse.json({ source: "live", via: "mcp", asOf: now.toISOString(), kite: "live", funds, stocks, sips } satisfies PortfolioPayload);
      } catch (error) {
        if (error instanceof McpError && error.needsLogin) {
          await clearMcp(user.email);
          kite = "expired";
        } else {
          kite = "error";
          kiteMessage = error instanceof Error ? error.message : "Kite didn't respond";
        }
      }
    }
  }

  const saved = await lastSnapshot(user.email);
  if (!saved) return NextResponse.json({ ...empty, kite, kiteMessage });
  return NextResponse.json({ ...saved, kite, kiteMessage } satisfies PortfolioPayload);
}
