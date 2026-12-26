import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { requireUser } from "@/lib/apiAuth";
import { NotSaved, dbConfigured } from "@/lib/db";
import { encrypt, encryptionConfigured } from "@/lib/crypto";
import { McpError, authorizeUrl, discoverAuth, pkce, registerClient } from "@/lib/mcpClient";
import { mcpClientId } from "@/lib/brokerStore";
import { signInBroker } from "@/lib/brokerSync";

export const dynamic = "force-dynamic";

/**
 * GET /api/brokers/<broker>/login?next=/settings: sign in to a broker's MCP
 * server (INDmoney). Finds its OAuth endpoints, registers Miradhana as a client
 * the first time, and sends the person to the broker's own sign-in page with
 * PKCE. The state and verifier wait in encrypted, httpOnly cookies for 10
 * minutes. Off (404) for brokers that don't sign in this way or whose data
 * source is off. Goes back with `?broker=not-approved` when the broker refuses
 * to register this install's address.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ broker: string }> }) {
  const user = await requireUser();
  if (user.error) return user.error;
  const target = signInBroker((await context.params).broker);
  if (!target) return NextResponse.json({ error: "not found" }, { status: 404 });
  const origin = request.nextUrl.origin;
  const nextParam = request.nextUrl.searchParams.get("next") ?? "/settings/brokers";
  const next = /^\/(?!\/)[\w\-/]*$/.test(nextParam) ? nextParam : "/settings/brokers";
  const back = (code: string) => NextResponse.redirect(`${origin}${next}?broker=${code}&which=${target.broker}`);
  if (!dbConfigured() || !encryptionConfigured()) return back("setup-missing");

  const redirectUri = `${origin}/api/brokers/${target.broker}/callback`;
  let signInUrl: string;
  const state = randomBytes(16).toString("hex");
  const { verifier, challenge } = pkce();
  try {
    const endpoints = await discoverAuth(target.serverUrl);
    const clientId = await mcpClientId(target.serverUrl, redirectUri, () => registerClient(endpoints, redirectUri));
    signInUrl = authorizeUrl(endpoints, { clientId, redirectUri, challenge, state });
  } catch (error) {
    if (error instanceof NotSaved) return back("not-saved");
    return back(error instanceof McpError && error.code === "address-not-approved" ? "not-approved" : "unavailable");
  }
  const cookie = { httpOnly: true, secure: true, sameSite: "lax" as const, path: `/api/brokers/${target.broker}`, maxAge: 600 };
  const response = NextResponse.redirect(signInUrl);
  response.cookies.set("bmcp_state", state, cookie);
  response.cookies.set("bmcp_verifier", encrypt(verifier, "cookie:bmcp_verifier"), cookie);
  response.cookies.set("bmcp_next", next, cookie);
  return response;
}
