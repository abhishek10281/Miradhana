import "server-only";
import { db } from "@/lib/db";
import { ordersToSave } from "@/lib/snapshotChanges";
import { orderIdentity, withoutDuplicateOrders, type LogMove, type MfOrder } from "@/lib/sipHistory";
import type { PlanningOrder } from "@/lib/planning";

/**
 * Save orders: from Kite only new or changed ones (status, amount, units, NAV);
 * imports never overwrite saved orders and skip orders already saved from
 * Kite under another id (same fund, day, side and units). Returns how many
 * were written.
 */
export async function saveOrders(userId: string, fetchedOrders: MfOrder[]) {
  if (!fetchedOrders.length) return 0;
  const client = db();
  if (!client) throw new Error("database not configured");
  let orders = fetchedOrders;
  if (fetchedOrders[0].source === "kite") {
    // Kite returns the same orders on every sync: write only new ones or ones whose status or amounts changed.
    const { data: saved } = await client.from("mf_orders").select("order_key, status, amount, units, nav").eq("user_id", userId).in("order_key", fetchedOrders.map((order) => order.order_key));
    orders = ordersToSave(fetchedOrders, saved ?? []);
    if (!orders.length) return 0;
  } else {
    // Console's tradebook and Kite's order API give the same order different ids.
    const days = [...new Set(fetchedOrders.map((order) => order.traded_on))];
    const { data: sameDays } = await client.from("mf_orders").select("fund_id, fund, transaction_type, units, traded_on").eq("user_id", userId).in("traded_on", days);
    const savedIdentities = new Set((sameDays ?? []).map((order) => orderIdentity(order as MfOrder)).filter(Boolean));
    orders = fetchedOrders.filter((order) => !savedIdentities.has(orderIdentity(order) ?? ""));
    if (!orders.length) return 0;
  }
  const rows = orders.map((order) => ({ user_id: userId, broker: "zerodha", ...order }));
  for (let start = 0; start < rows.length; start += 500) {
    const { error } = await client.from("mf_orders").upsert(rows.slice(start, start + 500), { onConflict: "user_id,order_key", ignoreDuplicates: rows[0].source === "import" });
    if (error) throw new Error(error.message);
  }
  return rows.length;
}

/** Orders and money-in log rows for one financial year (April to March). */
export async function loadYear(userId: string, fy: string) {
  const client = db()!;
  const startYear = Number(fy.slice(0, 4));
  const from = `${startYear}-04-01`;
  const to = `${startYear + 1}-03-31`;
  const [{ data: orders }, { data: log }] = await Promise.all([
    client
      .from("mf_orders")
      .select("order_key, source, fund_id, fund, transaction_type, is_sip, status, amount, units, nav, traded_on")
      .eq("user_id", userId)
      .gte("traded_on", from)
      .lte("traded_on", to)
      .limit(10000),
    client.from("investments").select("at, instrument_id, name, amount").eq("user_id", userId).eq("kind", "mf").eq("type", "invest").gte("at", `${from}T00:00:00+05:30`).lte("at", `${to}T23:59:59+05:30`).limit(10000),
  ]);
  return { orders: withoutDuplicateOrders((orders ?? []) as MfOrder[]), log: (log ?? []) as LogMove[] };
}

/** Which financial years have orders or money-in log rows. */
export async function dataRange(userId: string) {
  const client = db()!;
  const [{ data: firstOrder }, { data: lastImport }, { data: l1 }, { data: cap }] = await Promise.all([
    client.from("mf_orders").select("traded_on").eq("user_id", userId).order("traded_on", { ascending: true }).limit(1).maybeSingle(),
    client.from("mf_orders").select("traded_on").eq("user_id", userId).eq("source", "import").order("traded_on", { ascending: false }).limit(1).maybeSingle(),
    client.from("investments").select("at").eq("user_id", userId).eq("kind", "mf").order("at", { ascending: true }).limit(1).maybeSingle(),
    client.from("mf_orders").select("created_at").eq("user_id", userId).eq("source", "kite").order("created_at", { ascending: true }).limit(1).maybeSingle(),
  ]);
  return { firstOrder: firstOrder?.traded_on ?? null, importedUpTo: lastImport?.traded_on ?? null, trackingSince: l1?.at ?? null, capturingSince: cap?.created_at ?? null };
}

/** Every saved buy and sell for one user, oldest first, whatever its status (the planning logic skips orders that didn't complete): purchase lots, lock-in and SIP debit days. */
export async function loadAllOrders(userId: string) {
  const client = db()!;
  const { data, error } = await client
    .from("mf_orders")
    .select("source, fund_id, fund, transaction_type, is_sip, status, units, amount, traded_on")
    .eq("user_id", userId)
    .order("traded_on", { ascending: true })
    .limit(20000);
  if (error) throw new Error(error.message);
  // Dates as YYYY-MM-DD whatever the driver hands back (some return a full timestamp); one row per real order.
  const orders = ((data ?? []) as (PlanningOrder & { source: MfOrder["source"] })[]).map((order) => ({ ...order, traded_on: String(order.traded_on).slice(0, 10) }));
  return withoutDuplicateOrders(orders).map(({ source: _source, ...order }) => order);
}
