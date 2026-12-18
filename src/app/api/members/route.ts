import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/apiAuth";
import { forgetAccess, ownerEmails } from "@/lib/access";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Owners: list owners and invited members. */
export async function GET() {
  const user = await requireOwner();
  if (user.error) return user.error;
  const client = db();
  if (!client) return NextResponse.json({ configured: false, owners: ownerEmails, members: [] });
  const { data, error } = await client.from("members").select("email, invited_by, invited_at, note").order("invited_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  return NextResponse.json({ configured: true, owners: ownerEmails, members: data });
}

/** Owners: invite a Google account. Body: { email, note? } */
export async function POST(request: NextRequest) {
  const user = await requireOwner();
  if (user.error) return user.error;
  const client = db();
  if (!client) return NextResponse.json({ error: "database not configured" }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as { email?: string; note?: string };
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (ownerEmails.includes(email)) return NextResponse.json({ error: "That account is already an owner." }, { status: 400 });
  const note = body.note ? String(body.note).slice(0, 200) : null;
  const { error } = await client.from("members").upsert({ email, invited_by: user.email, note }, { onConflict: "email" });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  forgetAccess(email);
  await recordAudit(user.email, "member_invited", { target: email });
  return NextResponse.json({ invited: email });
}

/** Owners: remove an invite. ?email=... Their data stays until deleted separately. */
export async function DELETE(request: NextRequest) {
  const user = await requireOwner();
  if (user.error) return user.error;
  const client = db();
  if (!client) return NextResponse.json({ error: "database not configured" }, { status: 503 });
  const email = (request.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "email required" }, { status: 400 });
  const { error } = await client.from("members").delete().eq("email", email);
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  forgetAccess(email);
  await recordAudit(user.email, "member_removed", { target: email });
  return NextResponse.json({ removed: email });
}
