import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { connectionViews, syncBrokers } from "@/lib/brokerSync";

export const dynamic = "force-dynamic";

/**
 * POST /api/brokers/sync: Settings → Brokers "Sync now". Body `{ id? }`: one
 * connection (`zerodha-mcp`, `zerodha-app`, `groww`), or every connection that
 * can be read when left out. Reads them (read-only), saves the consolidated
 * portfolio when something changed, and answers `{ live, saved, liveBrokers,
 * connections }` with each connection's new status.
 */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user.error) return user.error;
  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  const only = typeof body.id === "string" && /^[a-z0-9-]{1,40}$/.test(body.id) ? body.id : undefined;
  const sync = await syncBrokers(user.email, { only });
  const { connections } = await connectionViews(user.email);
  return NextResponse.json({ live: sync.live, saved: sync.saved, liveBrokers: sync.liveBrokers, connections });
}
