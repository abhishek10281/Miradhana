import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requireUser } from "@/lib/apiAuth";
import { NotSaved, dbConfigured } from "@/lib/db";
import { encrypt, encryptionConfigured } from "@/lib/crypto";
import { authorizeUrl } from "@/lib/kiteMcp";
import { pkce } from "@/lib/mcpClient";
import { clientIdFor } from "@/lib/kiteMcpStore";

export const dynamic = "force-dynamic";
const COOKIE = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/kite-mcp", maxAge: 600 };

/** Quick connect: send the user to Kite's own sign-in page. No API keys needed. */
export async function GET(request: Request) {
  const user = await requireUser();
  if (user.error) return user.error;
  const url = new URL(request.url);
  const origin = url.origin;
  const nextParam = url.searchParams.get("next") ?? "/settings/brokers";
  const next = /^\/(?!\/)[\w\-/]*$/.test(nextParam) ? nextParam : "/settings/brokers";
  if (!dbConfigured() || !encryptionConfigured()) return NextResponse.redirect(`${origin}${next}?kite=setup-missing`);

  const redirectUri = `${origin}/api/kite-mcp/callback`;
  let clientId: string;
  try {
    clientId = await clientIdFor(redirectUri);
  } catch (error) {
    return NextResponse.redirect(`${origin}${next}?kite=${error instanceof NotSaved ? "not-saved" : "mcp-unavailable"}`);
  }
  const state = randomBytes(16).toString("hex");
  const { verifier, challenge } = pkce();
  const response = NextResponse.redirect(await authorizeUrl({ clientId, redirectUri, challenge, state }));
  response.cookies.set("kmcp_state", state, COOKIE);
  response.cookies.set("kmcp_verifier", encrypt(verifier, "cookie:kmcp_verifier"), COOKIE);
  response.cookies.set("kmcp_next", next, COOKIE);
  return response;
}
