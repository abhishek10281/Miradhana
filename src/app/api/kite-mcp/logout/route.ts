import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { clearMcp, removeMcp } from "@/lib/kiteMcpStore";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** POST: end today's quick-connect session but remember the Zerodha account shown in Settings. */
export async function POST() {
  const user = await requireUser();
  if (user.error) return user.error;
  await clearMcp(user.email);
  await recordAudit(user.email, "kite_disconnected", { target: "mcp" });
  return NextResponse.json({ loggedOut: true });
}

/** DELETE: disconnect quick connect entirely, forgetting the Zerodha account. */
export async function DELETE() {
  const user = await requireUser();
  if (user.error) return user.error;
  await removeMcp(user.email);
  await recordAudit(user.email, "kite_disconnected", { target: "mcp", detail: { forgotAccount: true } });
  return NextResponse.json({ removed: true });
}
