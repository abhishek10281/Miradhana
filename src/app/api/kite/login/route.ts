import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requireUser } from "@/lib/apiAuth";
import { getKite } from "@/lib/kiteStore";
import { kiteLoginUrl } from "@/lib/kite";

export const dynamic = "force-dynamic";

/** Starts the daily Kite login for the signed-in user, with a one-time state checked on the way back. */
export async function GET(request: Request) {
  const user = await requireUser();
  if (user.error) return user.error;
  const kite = await getKite(user.email).catch(() => null);
  const origin = new URL(request.url).origin;
  if (!kite) return NextResponse.redirect(`${origin}/settings/brokers?kite=no-keys`);
  const state = randomBytes(16).toString("hex");
  // where to come back to after Kite (same-site paths only)
  const nextParam = new URL(request.url).searchParams.get("next") ?? "/settings/brokers";
  const next = /^\/(?!\/)[\w\-/]*$/.test(nextParam) ? nextParam : "/settings/brokers";
  const response = NextResponse.redirect(kiteLoginUrl(kite.apiKey, state));
  response.cookies.set("kite_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/kite", maxAge: 600 });
  response.cookies.set("kite_next", next, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/kite", maxAge: 600 });
  return response;
}
