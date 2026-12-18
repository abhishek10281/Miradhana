import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { dbConfigured } from "@/lib/db";
import { encryptionConfigured } from "@/lib/crypto";
import { deleteSession } from "@/lib/kite";
import { getKite, removeKite, saveKeys } from "@/lib/kiteStore";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** Save this user's own Kite Connect app keys (secret encrypted at rest). Body: { apiKey, apiSecret } */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured() || !encryptionConfigured()) return NextResponse.json({ error: "Miradhana isn't set up to store Kite keys yet." }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as { apiKey?: string; apiSecret?: string };
  const apiKey = String(body.apiKey ?? "").trim();
  const apiSecret = String(body.apiSecret ?? "").trim();
  if (!/^[a-z0-9]{8,64}$/i.test(apiKey)) return NextResponse.json({ error: "The API key should be letters and numbers, from your Kite developer console." }, { status: 400 });
  if (!/^[a-z0-9]{8,128}$/i.test(apiSecret)) return NextResponse.json({ error: "The API secret should be letters and numbers, from your Kite developer console." }, { status: 400 });
  await saveKeys(user.email, apiKey, apiSecret);
  return NextResponse.json({ saved: true });
}

/** Disconnect Kite: end today's session at Kite and forget the keys. History stays. */
export async function DELETE() {
  const user = await requireUser();
  if (user.error) return user.error;
  const kite = await getKite(user.email).catch(() => null);
  if (kite?.token) await deleteSession(kite.apiKey, kite.token);
  await removeKite(user.email);
  await recordAudit(user.email, "kite_disconnected", { target: "app", detail: { forgotKeys: true } });
  return NextResponse.json({ removed: true });
}
