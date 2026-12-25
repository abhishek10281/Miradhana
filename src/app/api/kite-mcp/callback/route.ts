import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { NotSaved } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { tokenExpiry } from "@/lib/kite";
import { exchangeCode, fetchPortfolioViaMcp } from "@/lib/kiteMcp";
import { McpError } from "@/lib/mcpClient";
import { clientIdFor, forgetClient, markMcpSynced, saveMcp } from "@/lib/kiteMcpStore";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** Kite MCP sends the user back here with an authorization code after they sign in on Kite. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const saved = request.cookies.get("kmcp_next")?.value ?? "/settings/brokers";
  const next = /^\/(?!\/)[\w\-/]*$/.test(saved) ? saved : "/settings/brokers";
  const back = (query: string) => {
    const response = NextResponse.redirect(`${origin}${next}?kite=${query}`);
    for (const name of ["kmcp_state", "kmcp_verifier", "kmcp_next"]) response.cookies.delete({ name, path: "/api/kite-mcp" });
    return response;
  };
  const user = await requireUser();
  if (user.error) return user.error;

  const searchParams = request.nextUrl.searchParams;
  const state = searchParams.get("state");
  if (!state || state !== request.cookies.get("kmcp_state")?.value) return back("state-mismatch");
  if (searchParams.get("error")) return back(searchParams.get("error") === "access_denied" ? "cancelled" : "failed");
  const code = searchParams.get("code");
  if (!code || code.length > 2048) return back("no-token");
  let verifier: string;
  try {
    verifier = decrypt(request.cookies.get("kmcp_verifier")?.value ?? "", "cookie:kmcp_verifier");
  } catch {
    return back("state-mismatch");
  }

  const redirectUri = `${origin}/api/kite-mcp/callback`;
  try {
    const clientId = await clientIdFor(redirectUri);
    const token = await exchangeCode({ code, verifier, clientId, redirectUri });
    // Kite ends every session at 6 AM IST; never trust a token past that.
    const sixAm = tokenExpiry();
    const expiresAt = token.expiresIn ? new Date(Math.min(Date.now() + token.expiresIn * 1000, sixAm.getTime())) : sixAm;
    await saveMcp(user.email, token.accessToken, expiresAt);
    try {
      const { profile } = await fetchPortfolioViaMcp(token.accessToken);
      await markMcpSynced(user.email, profile.user_id, profile.user_name ?? profile.user_shortname);
    } catch {
      // The token is saved; the dashboard fetch will report any problem.
    }
    await recordAudit(user.email, "kite_connected", { target: "mcp" });
    return back("connected");
  } catch (error) {
    if (error instanceof NotSaved) return back("not-saved");
    if (error instanceof McpError && /client/i.test(error.message)) await forgetClient(redirectUri);
    return back("failed");
  }
}
