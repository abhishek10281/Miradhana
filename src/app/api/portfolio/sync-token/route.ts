import { NextResponse } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { createToken, readTokenStatus, revokeToken } from "@/lib/personalTokens";

export const dynamic = "force-dynamic";

const TABLE = "kite_sync_tokens";

/** The signed-in person, or the answer to send when they can't manage a Kite sync token. */
async function guard() {
  const user = await requireUser();
  if (user.error) return { error: user.error };
  if (!dbConfigured()) return { error: NextResponse.json({ configured: false, error: "Kite sync needs the database." }, { status: 503 }) };
  return { email: user.email };
}

/** GET /api/portfolio/sync-token: whether a Kite sync token exists, and when it was made and last saved something. */
export async function GET() {
  const access = await guard();
  if (access.error) return access.error;
  try {
    return NextResponse.json({ configured: true, ...(await readTokenStatus(TABLE, access.email)) });
  } catch {
    return NextResponse.json({ error: "Couldn't read the Kite sync token. Run migration 0007_kite_sync_tokens.sql first." }, { status: 502 });
  }
}

/** POST /api/portfolio/sync-token: make a new Kite sync token, replacing the old one. The token is in this answer only. */
export async function POST() {
  const access = await guard();
  if (access.error) return access.error;
  try {
    const { token, status } = await createToken(TABLE, access.email, "cks_");
    return NextResponse.json({ configured: true, token, ...status }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Couldn't make a token." }, { status: 502 });
  }
}

/** DELETE /api/portfolio/sync-token: revoke the Kite sync token. */
export async function DELETE() {
  const access = await guard();
  if (access.error) return access.error;
  try {
    await revokeToken(TABLE, access.email);
    return NextResponse.json({ configured: true, active: false });
  } catch {
    return NextResponse.json({ error: "Couldn't revoke the token." }, { status: 502 });
  }
}
