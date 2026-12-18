import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { SYNC_KEYS } from "@/lib/syncKeys";

export const dynamic = "force-dynamic";

const isKey = (key: string): key is (typeof SYNC_KEYS)[number] => (SYNC_KEYS as readonly string[]).includes(key);

/** GET /api/state: every synced setting for the signed-in user, with when it last changed. */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  const client = db();
  if (!client) return NextResponse.json({ configured: false, state: {} });
  const { data, error } = await client.from("app_state").select("key, value, updated_at").eq("user_id", user.email).in("key", [...SYNC_KEYS]);
  if (error) return NextResponse.json({ configured: true, error: error.message }, { status: 502 });
  return NextResponse.json({
    configured: true,
    state: Object.fromEntries((data ?? []).map((row) => [row.key, { value: row.value, updatedAt: row.updated_at }])),
  });
}

/** Body: { key: value, ... } for any of SYNC_KEYS. Unknown keys are ignored. */
export async function PUT(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  const client = db();
  if (!client) return NextResponse.json({ configured: false }, { status: 200 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const now = new Date().toISOString();
  const rows = Object.entries(body)
    .filter(([key, value]) => isKey(key) && value !== undefined)
    .map(([key, value]) => ({ user_id: user.email, key, value, updated_at: now }));
  if (!rows.length) return NextResponse.json({ saved: 0 });
  if (JSON.stringify(rows).length > 512_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  const { error } = await client.from("app_state").upsert(rows, { onConflict: "user_id,key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  return NextResponse.json({ saved: rows.length, at: now });
}
