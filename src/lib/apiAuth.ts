import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAllowed, isOwner } from "@/lib/access";
import { DEMO_USER, LOCAL_USER, accessMode, enabledDataSources } from "@/lib/config";
import type { DataSourceKey } from "@/lib/dataSources";
import { isDemoRequest } from "@/lib/demoRequest";
import { needsDatabase } from "@/lib/personDatabase";

/** The person a request is for, or the answer to send instead. */
type UserResult = { email: string; owner: boolean; name?: string; demo?: boolean; needsDatabase?: boolean; error?: undefined } | { error: NextResponse; email?: undefined; owner?: undefined; name?: undefined; demo?: undefined; needsDatabase?: undefined };

/**
 * The person behind this request. In open mode (no Google sign-in configured)
 * that is always the one local user; for a visitor of `/demo` the demo's
 * made-up person; otherwise the Google session, re-checked against the owners
 * and invites even though middleware already did. Someone who has to bring
 * their own database and hasn't yet is answered 409, except on the few routes
 * that work without one (`database: "optional"`).
 */
export async function requireUser(options: { database?: "optional" } = {}): Promise<UserResult> {
  const mode = accessMode();
  if (mode === "open") return { email: LOCAL_USER.email, owner: true, name: LOCAL_USER.name };
  if (mode === "locked") return { error: NextResponse.json({ error: "sign-in isn't configured" }, { status: 503 }) };
  if (await isDemoRequest()) return { email: DEMO_USER.email, owner: false, name: DEMO_USER.name, demo: true };
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email || !(await isAllowed(email))) {
    return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  let missing: boolean;
  try {
    missing = await needsDatabase(email);
  } catch {
    return { error: NextResponse.json({ error: "Miradhana couldn't look up where your data is. Try again." }, { status: 502 }) };
  }
  if (missing && options.database !== "optional") return { error: NextResponse.json({ error: "Connect your database in Settings first.", needsDatabase: true }, { status: 409 }) };
  return { email, owner: isOwner(email), name: session?.user?.name ?? undefined, needsDatabase: missing };
}

/** The data sources this person sees: the install's, or only the demo for a visitor of `/demo`, so no broker looks connectable there. */
export const dataSourcesFor = (user: { demo?: boolean }): DataSourceKey[] => (user.demo ? ["demo"] : enabledDataSources());

/** Like `requireUser`, but answers 403 unless the person is an owner. */
export async function requireOwner(): Promise<UserResult> {
  const user = await requireUser();
  if (user.error) return user;
  if (!user.owner) return { error: NextResponse.json({ error: "owners only" }, { status: 403 }) };
  return user;
}
