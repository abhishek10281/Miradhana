import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { clearSession, getKite } from "@/lib/kiteStore";
import { deleteSession } from "@/lib/kite";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** End today's Kite session but keep the app keys, so "Log in with Kite" works again later. */
export async function POST() {
  const user = await requireUser();
  if (user.error) return user.error;
  const kite = await getKite(user.email).catch(() => null);
  if (kite?.token) await deleteSession(kite.apiKey, kite.token);
  await clearSession(user.email);
  await recordAudit(user.email, "kite_disconnected", { target: "app" });
  return NextResponse.json({ loggedOut: true });
}
