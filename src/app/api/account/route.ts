import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { ownerEmails } from "@/lib/access";
import { dbConfigured } from "@/lib/db";
import { confirmationMatches, deletionBlockedReason } from "@/lib/account";
import { deleteAccount } from "@/lib/accountDb";

export const dynamic = "force-dynamic";

/** Cookie names Auth.js uses for the session (plain and on HTTPS). */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

/**
 * DELETE /api/account `{ confirm: "<your email>" }`: removes every row of
 * the signed-in person in every table, then ends their session. The last
 * owner can't delete themselves (403).
 */
export async function DELETE(request: NextRequest) {
  const user = await requireUser({ database: "optional" });
  if (user.error) return user.error;
  const body = (await request.json().catch(() => ({}))) as { confirm?: unknown };
  if (!confirmationMatches(body.confirm, user.email)) return NextResponse.json({ error: "Type your email address exactly to confirm." }, { status: 400 });
  const blocked = deletionBlockedReason(user.email, ownerEmails);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  if (!dbConfigured()) return NextResponse.json({ error: "database not configured" }, { status: 503 });
  const result = await deleteAccount(user.email);
  if (result.failed.length) return NextResponse.json({ error: `Some data couldn't be deleted (${result.failed.join(", ")}). Try again.`, removed: result.removed }, { status: 502 });
  const response = NextResponse.json({ deleted: true, removed: result.removed, stillOwner: user.owner });
  for (const name of SESSION_COOKIES) response.cookies.set({ name, value: "", path: "/", maxAge: 0 });
  return response;
}
