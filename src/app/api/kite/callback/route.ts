import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { getKite, saveSession } from "@/lib/kiteStore";
import { KiteError, createSession, tokenExpiry } from "@/lib/kite";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/**
 * Kite sends the user back here (the redirect URL each user sets in their own
 * Kite app) with a request_token. Exchange it at once for today's access token.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const saved = request.cookies.get("kite_next")?.value ?? "/settings/brokers";
  const next = /^\/(?!\/)[\w\-/]*$/.test(saved) ? saved : "/settings/brokers";
  const back = (query: string) => {
    const response = NextResponse.redirect(`${origin}${next}?kite=${query}`);
    response.cookies.delete({ name: "kite_state", path: "/api/kite" });
    response.cookies.delete({ name: "kite_next", path: "/api/kite" });
    return response;
  };
  const user = await requireUser();
  if (user.error) return user.error;

  const searchParams = request.nextUrl.searchParams;
  const state = searchParams.get("state");
  if (!state || state !== request.cookies.get("kite_state")?.value) return back("state-mismatch");
  if (searchParams.get("status") && searchParams.get("status") !== "success") return back("cancelled");
  const requestToken = searchParams.get("request_token");
  if (!requestToken || !/^[A-Za-z0-9]{8,64}$/.test(requestToken)) return back("no-token");

  const kite = await getKite(user.email).catch(() => null);
  if (!kite) return back("no-keys");
  try {
    const session = await createSession(kite.apiKey, kite.apiSecret, requestToken);
    await saveSession(user.email, session.access_token, tokenExpiry(), session.user_id, session.user_name ?? session.user_shortname);
  } catch (error) {
    const message = error instanceof KiteError ? error.message : "failed";
    return back(/not enabled/i.test(message) ? "wrong-account" : "failed");
  }
  await recordAudit(user.email, "kite_connected", { target: "app" });
  return back("connected");
}
