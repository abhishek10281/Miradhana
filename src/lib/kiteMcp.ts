import "server-only";
import type { KiteHolding, KiteMfHolding } from "@/lib/kite";
import { McpSession, authorizeUrl as mcpAuthorizeUrl, discoverAuth, exchangeCode as mcpExchangeCode, registerClient as mcpRegisterClient } from "@/lib/mcpClient";

/**
 * Zerodha's adapter for Kite quick connect, through Zerodha's hosted Kite MCP
 * server (https://mcp.kite.trade). The person signs in on Kite's own pages
 * with OAuth 2.1 (dynamic client registration + PKCE), so nobody needs a Kite
 * Connect app or API keys. Sign-in and MCP go through the generic broker MCP
 * client (src/lib/mcpClient.ts) with Kite's addresses; every call passes the
 * read-only rule there, and only `portfolio` (profile, holdings) and
 * `mutual_funds` (holdings) are used.
 */
const MCP_BASE = (process.env.KITE_MCP_URL ?? "https://mcp.kite.trade").replace(/\/$/, "");
const RESOURCE = `${MCP_BASE}/mcp`;

/** Kite MCP's OAuth endpoints: discovered, with `<KITE_MCP_URL>/authorize|token|register` as the fallback. */
const kiteAuth = () => discoverAuth(RESOURCE, { base: MCP_BASE });

/** Register Miradhana as a public OAuth client for this redirect URL with Kite MCP. */
export async function registerClient(redirectUri: string): Promise<string> {
  return mcpRegisterClient(await kiteAuth(), redirectUri, { grantTypes: ["authorization_code"], scope: null });
}

/** Kite MCP authorisation URL to send the person to, for the registered client. */
export async function authorizeUrl(options: { clientId: string; redirectUri: string; challenge: string; state: string }) {
  return mcpAuthorizeUrl(await kiteAuth(), { ...options, scope: "default" });
}

/** Swap the authorization code for an access token. */
export async function exchangeCode(options: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  const token = await mcpExchangeCode(await kiteAuth(), options);
  return { accessToken: token.accessToken, expiresIn: token.expiresIn };
}

/** The Zerodha profile the Kite MCP session belongs to. */
interface McpProfile {
  user_id?: string;
  user_name?: string;
  user_shortname?: string;
}

/** Profile, mutual funds and demat holdings through Kite MCP. SIPs aren't exposed there. */
export async function fetchPortfolioViaMcp(token: string) {
  const mcp = await McpSession.open(RESOURCE, token, "Kite");
  try {
    const profile = (await mcp.callTool("portfolio", { mode: "profile" })) as McpProfile;
    const fundHoldings = (await mcp.callTool("mutual_funds", { mode: "holdings" })) as KiteMfHolding[] | { data: KiteMfHolding[] };
    const stockHoldings: KiteHolding[] = [];
    // Advance by the rows actually returned; the server may send shorter pages than asked for.
    for (let from = 0, guard = 0; guard < 50; guard++) {
      const page = (await mcp.callTool("portfolio", { mode: "holdings", type: "full", from, limit: 500 })) as { data: KiteHolding[]; pagination?: { has_more?: boolean } } | KiteHolding[];
      const rows = Array.isArray(page) ? page : (page.data ?? []);
      stockHoldings.push(...rows);
      if (Array.isArray(page) || !page.pagination?.has_more || rows.length === 0) break;
      from += rows.length;
    }
    return { profile, fundHoldings: Array.isArray(fundHoldings) ? fundHoldings : (fundHoldings.data ?? []), stockHoldings };
  } finally {
    await mcp.close();
  }
}
