import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAllowed, isOwner } from "@/lib/access";
import { LOCAL_USER, accessMode } from "@/lib/config";

/** The person a request is for, or the answer to send instead. */
type UserResult = { email: string; owner: boolean; name?: string; error?: undefined } | { error: NextResponse; email?: undefined; owner?: undefined; name?: undefined };

/**
 * The person behind this request. In open mode (no Google sign-in configured)
 * that is always the one local user; otherwise the Google session, re-checked
 * against the owners and invites even though middleware already did.
 */
export async function requireUser(): Promise<UserResult> {
  const mode = accessMode();
  if (mode === "open") return { email: LOCAL_USER.email, owner: true, name: LOCAL_USER.name };
  if (mode === "locked") return { error: NextResponse.json({ error: "sign-in isn't configured" }, { status: 503 }) };
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email || !(await isAllowed(email))) {
    return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  return { email, owner: isOwner(email), name: session?.user?.name ?? undefined };
}

/** Like `requireUser`, but answers 403 unless the person is an owner. */
export async function requireOwner(): Promise<UserResult> {
  const user = await requireUser();
  if (user.error) return user;
  if (!user.owner) return { error: NextResponse.json({ error: "owners only" }, { status: 403 }) };
  return user;
}
