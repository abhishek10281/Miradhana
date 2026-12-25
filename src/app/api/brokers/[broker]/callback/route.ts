import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { NotSaved } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { McpError, discoverAuth, exchangeCode } from "@/lib/mcpClient";
import { forgetMcpClient, mcpClientId, saveConnection } from "@/lib/brokerStore";
import { signInBroker, syncBrokers } from "@/lib/brokerSync";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/**
 * GET /api/brokers/<broker>/callback: the broker sends the person back here
 * after they sign in. Checks the state, swaps the code (with the PKCE
 * verifier) for a token, saves the connection with its tokens encrypted,
 * reads its holdings once, and goes back to `next` with `?broker=connected`
 * (or what went wrong).
 */
export async function GET(request: NextRequest, context: { params: Promise<{ broker: string }> }) {
  const target = signInBroker((await context.params).broker);
  if (!target) return NextResponse.json({ error: "not found" }, { status: 404 });
  const origin = request.nextUrl.origin;
  const saved = request.cookies.get("bmcp_next")?.value ?? "/settings/brokers";
  const next = /^\/(?!\/)[\w\-/]*$/.test(saved) ? saved : "/settings/brokers";
  const back = (code: string) => {
    const response = NextResponse.redirect(`${origin}${next}?broker=${code}&which=${target.broker}`);
    for (const name of ["bmcp_state", "bmcp_verifier", "bmcp_next"]) response.cookies.delete({ name, path: `/api/brokers/${target.broker}` });
    return response;
  };
  const user = await requireUser();
  if (user.error) return user.error;

  const searchParams = request.nextUrl.searchParams;
  const state = searchParams.get("state");
  if (!state || state !== request.cookies.get("bmcp_state")?.value) return back("state-mismatch");
  if (searchParams.get("error")) return back(searchParams.get("error") === "access_denied" ? "cancelled" : "failed");
  const code = searchParams.get("code");
  if (!code || code.length > 4096) return back("failed");
  let verifier: string;
  try {
    verifier = decrypt(request.cookies.get("bmcp_verifier")?.value ?? "", "cookie:bmcp_verifier");
  } catch {
    return back("state-mismatch");
  }

  const redirectUri = `${origin}/api/brokers/${target.broker}/callback`;
  try {
    const endpoints = await discoverAuth(target.serverUrl);
    const clientId = await mcpClientId(target.serverUrl, redirectUri, async () => {
      throw new McpError("no client registered for this redirect URL");
    });
    const token = await exchangeCode(endpoints, { code, verifier, clientId, redirectUri });
    await saveConnection(user.email, {
      id: target.broker,
      broker: target.broker,
      method: "mcp-oauth",
      serverUrl: target.serverUrl,
      clientId,
      accessToken: token.accessToken,
      refreshToken: token.refreshToken,
      expiresAt: token.expiresIn ? new Date(Date.now() + token.expiresIn * 1000) : null,
    });
    await recordAudit(user.email, "broker_connected", { target: target.broker });
    // First read now, so Settings shows holdings straight away; a problem is recorded on the connection.
    await syncBrokers(user.email, { only: target.broker }).catch(() => undefined);
    return back("connected");
  } catch (error) {
    if (error instanceof NotSaved) return back("not-saved");
    if (error instanceof McpError && /client/i.test(error.message)) await forgetMcpClient(target.serverUrl, redirectUri);
    return back("failed");
  }
}
