import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";

export const dynamic = "force-dynamic";

/** GET /api/finance/history: snapshots, money in and out, SIP changes and current SIPs. */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  const client = db();
  if (!client) return NextResponse.json({ configured: false });

  const [snaps, investments, sipEv, sips] = await Promise.all([
    client.from("snapshots").select("id, taken_at, mf_invested, mf_current, stocks_invested, stocks_current").eq("user_id", user.email).order("taken_at", { ascending: true }).limit(2000),
    // "*" so the broker (migration 0010) comes along where the column exists.
    client.from("investments").select("*").eq("user_id", user.email).order("at", { ascending: false }).limit(500),
    client.from("sip_events").select("at, fund_id, fund, event, old_amount, new_amount").eq("user_id", user.email).order("at", { ascending: false }).limit(200),
    client.from("sips").select("fund_id, fund, amount, status, step_up, updated_at").eq("user_id", user.email).order("amount", { ascending: false }),
  ]);
  const err = snaps.error ?? investments.error ?? sipEv.error ?? sips.error;
  if (err) return NextResponse.json({ configured: true, error: err.message }, { status: 502 });

  return NextResponse.json({
    configured: true,
    snapshots: snaps.data,
    investments: (investments.data ?? []).map(({ at, kind, instrument_id, name, type, amount, units_delta, broker }) => ({ at, kind, instrument_id, name, type, amount, units_delta, broker: broker ?? null })),
    sipEvents: sipEv.data,
    sips: sips.data,
  });
}
