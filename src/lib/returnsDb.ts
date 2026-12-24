import "server-only";
import { answered, db } from "@/lib/db";
import type { TrackedHolding } from "@/lib/insights";

type Move = { at: string; kind: "mf" | "stock"; instrument_id: string; name: string; type: string; amount: number; units_delta: number | null; snapshot_id: string };

/**
 * Per-holding cash flows since Miradhana started tracking, for returns and XIRR.
 * Start value = the holding's value in the first snapshot. Money put in is the
 * rise in invested amount. For withdrawals and exits the money taken out is
 * valued at the price Miradhana last saw (units sold × value per unit), not the
 * cost of those units.
 */
export async function trackedHoldings(userId: string): Promise<{ since: string | null; holdings: TrackedHolding[] }> {
  const client = db();
  if (!client) throw new Error("database not configured");
  const first = answered(await client.from("snapshots").select("id, taken_at").eq("user_id", userId).order("taken_at", { ascending: true }).limit(1).maybeSingle());
  if (!first) return { since: null, holdings: [] };

  const [startRows, moveRows] = await Promise.all([
    client.from("holding_snapshots").select("kind, instrument_id, name, current").eq("snapshot_id", first.id),
    client
      .from("investments")
      .select("at, kind, instrument_id, name, type, amount, units_delta, snapshot_id")
      .eq("user_id", userId)
      .neq("type", "opening")
      .order("at", { ascending: true })
      .limit(5000),
  ]);
  const start = answered(startRows);
  const moves = answered(moveRows);

  const key = (kind: string, id: string) => `${kind}:${id}`;
  const map = new Map<string, TrackedHolding>();
  // A holding at several brokers has one row per broker: its start value adds them up.
  for (const row of start ?? []) {
    const existing = map.get(key(row.kind, row.instrument_id));
    if (existing) existing.startValue += Number(row.current);
    else map.set(key(row.kind, row.instrument_id), { kind: row.kind, id: row.instrument_id, name: row.name, startAt: first.taken_at, startValue: Number(row.current), moves: [] });
  }
  for (const move of (moves ?? []) as Move[]) {
    const holdingKey = key(move.kind, move.instrument_id);
    if (!map.has(holdingKey)) map.set(holdingKey, { kind: move.kind, id: move.instrument_id, name: move.name, startAt: first.taken_at, startValue: 0, moves: [] });
    let amount = Number(move.amount);
    const units = Number(move.units_delta ?? 0);
    if (amount < 0 && units < 0) {
      const price = await priceBefore(userId, move.kind, move.instrument_id, move.at);
      if (price) amount = units * price; // units < 0 -> money out
    }
    map.get(holdingKey)!.moves.push({ at: move.at, amount });
  }
  return { since: first.taken_at, holdings: [...map.values()] };
}

/** Value per unit from the latest snapshot before `at` that still held this instrument (its rows at every broker added up). */
async function priceBefore(userId: string, kind: string, id: string, at: string): Promise<number | null> {
  const client = db()!;
  const snaps = answered(await client.from("snapshots").select("id").eq("user_id", userId).lt("taken_at", at).order("taken_at", { ascending: false }).limit(20));
  for (const snapshot of snaps ?? []) {
    const rows = answered(await client.from("holding_snapshots").select("units, current").eq("snapshot_id", snapshot.id).eq("kind", kind).eq("instrument_id", id));
    const units = (rows ?? []).reduce((total, row) => total + Number(row.units), 0);
    const current = (rows ?? []).reduce((total, row) => total + Number(row.current), 0);
    if (units > 0) return current / units;
  }
  return null;
}
