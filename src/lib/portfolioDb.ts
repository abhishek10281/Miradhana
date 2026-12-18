import "server-only";
import { db } from "@/lib/db";
import type { PortfolioPayload, SipInfo, StockHolding } from "@/lib/portfolioData";
import type { Category, Holding } from "@/lib/types";
import { comparableSips, snapshotChanges, type ComparableHolding, type SavedPortfolio } from "@/lib/snapshotChanges";


/** Reading and writing a user's portfolio in the database (shared by the API routes). */
export async function categoryOverrides(userId: string): Promise<Record<string, Category>> {
  const { data } = (await db()!.from("app_state").select("value").eq("user_id", userId).eq("key", "categoryOverrides").maybeSingle()) ?? {};
  return (data?.value as Record<string, Category>) ?? {};
}

/** The last saved state for a user: the latest snapshot's holdings and their saved SIP list (null before the first snapshot). */
async function savedPortfolio(userId: string): Promise<SavedPortfolio | null> {
  const client = db()!;
  const { data: last } = await client.from("snapshots").select("id, taken_at").eq("user_id", userId).order("taken_at", { ascending: false }).limit(1).maybeSingle();
  if (!last) return null;
  const [{ data: holdingRows }, { data: sipRows }] = await Promise.all([
    client.from("holding_snapshots").select("kind, instrument_id, units, invested, current").eq("snapshot_id", last.id),
    client.from("sips").select("fund_id, amount, status, step_up").eq("user_id", userId),
  ]);
  return {
    takenAt: last.taken_at,
    holdings: (holdingRows ?? []).map((row) => ({ kind: row.kind, id: row.instrument_id, units: Number(row.units), invested: Number(row.invested), current: Number(row.current) })),
    sips: (sipRows ?? []).map((row) => ({ fundId: row.fund_id, amount: Number(row.amount), status: row.status, stepUp: Boolean(row.step_up) })),
  };
}

/**
 * Save a snapshot only when something changed since the last one (see
 * src/lib/snapshotChanges.ts): holdings, units, money invested or SIPs, or the
 * value on a new day. Returns whether it saved and why.
 */
export async function maybeSnapshot(userId: string, now: Date, funds: Holding[], stocks: StockHolding[], sips: Record<string, SipInfo> | null, source: "kite" | "manual" = "kite"): Promise<{ saved: boolean; reasons: string[] }> {
  const client = db()!;
  const fetched: ComparableHolding[] = [
    ...funds.map((fund) => ({ kind: "mf" as const, id: fund.id, units: fund.units, invested: fund.invested, current: fund.current })),
    ...stocks.map((stock) => ({ kind: "stock" as const, id: stock.symbol, units: stock.quantity, invested: stock.invested, current: stock.current })),
  ];
  const reasons = snapshotChanges(await savedPortfolio(userId), fetched, sips ? comparableSips(sips) : null, now);
  if (!reasons.length) return { saved: false, reasons };
  const payload = {
    taken_at: now.toISOString(),
    source,
    funds: funds.map((fund) => ({ id: fund.id, name: fund.name, category: fund.category, units: fund.units, invested: fund.invested, current: fund.current, extra: { folio: fund.folio, avgNav: fund.avgNav, lastNav: fund.lastNav } })),
    stocks: stocks.map((stock) => ({ id: stock.symbol, name: stock.symbol, category: stock.kind, units: stock.quantity, invested: stock.invested, current: stock.current, extra: { exchange: stock.exchange, isin: stock.isin, avgPrice: stock.avgPrice, lastPrice: stock.lastPrice, dayChangePct: stock.dayChangePct } })),
    ...(sips ? { sips: Object.entries(sips).map(([id, value]) => ({ fund_id: id, fund: value.fund, amount: value.amount, status: value.status, step_up: value.stepUp })) } : {}),
  };
  const { error } = await client.rpc("ingest_snapshot", { p_user: userId, payload });
  if (error) throw new Error(error.message);
  return { saved: true, reasons };
}

/** The latest saved snapshot, used when Kite isn't logged in. */
export async function lastSnapshot(userId: string): Promise<Omit<PortfolioPayload, "kite"> | null> {
  const client = db()!;
  const { data: snapshot } = await client.from("snapshots").select("id, taken_at").eq("user_id", userId).order("taken_at", { ascending: false }).limit(1).maybeSingle();
  if (!snapshot) return null;
  const [{ data: rows }, { data: sipRows }] = await Promise.all([
    client.from("holding_snapshots").select("kind, instrument_id, name, category, units, invested, current, extra").eq("snapshot_id", snapshot.id),
    client.from("sips").select("fund_id, fund, amount, status, step_up").eq("user_id", userId).neq("status", "stopped"),
  ]);
  const toNumber = (value: unknown) => Number(value ?? 0);
  type Row = { kind: string; instrument_id: string; name: string; category: string; units: number; invested: number; current: number; extra: Record<string, unknown> | null };
  const all = (rows ?? []) as Row[];
  const funds: Holding[] = all
    .filter((row) => row.kind === "mf")
    .map((row) => ({ id: row.instrument_id, name: row.name, folio: String(row.extra?.folio ?? ""), category: row.category as Category, units: toNumber(row.units), avgNav: toNumber(row.extra?.avgNav), lastNav: toNumber(row.extra?.lastNav), invested: toNumber(row.invested), current: toNumber(row.current) }));
  const stocks: StockHolding[] = all
    .filter((row) => row.kind === "stock")
    .map((row) => ({ symbol: row.instrument_id, exchange: String(row.extra?.exchange ?? "NSE"), isin: String(row.extra?.isin ?? ""), kind: row.category, quantity: toNumber(row.units), avgPrice: toNumber(row.extra?.avgPrice), lastPrice: toNumber(row.extra?.lastPrice), invested: toNumber(row.invested), current: toNumber(row.current), dayChangePct: toNumber(row.extra?.dayChangePct) }));
  return { source: "saved", asOf: snapshot.taken_at, funds, stocks, sips: toSips(sipRows ?? []) };
}

type SipRow = { fund_id: string; fund: string | null; amount: number; status: string; step_up: boolean | null };
function toSips(rows: SipRow[]): Record<string, SipInfo> {
  const toNumber = (value: unknown) => Number(value ?? 0);
  const sips: Record<string, SipInfo> = {};
  for (const sipRow of rows) sips[sipRow.fund_id] = { fund: sipRow.fund ?? sipRow.fund_id, amount: sipRow.status === "active" ? toNumber(sipRow.amount) : 0, status: sipRow.status === "active" ? "active" : "paused", stepUp: Boolean(sipRow.step_up), pausedAmount: sipRow.status === "paused" ? toNumber(sipRow.amount) || undefined : undefined };
  return sips;
}

/** SIPs last seen from Kite Connect, kept for when only quick connect (no SIP list) is available. */
export async function knownSips(userId: string) {
  const { data } = await db()!.from("sips").select("fund_id, fund, amount, status, step_up").eq("user_id", userId).neq("status", "stopped");
  return toSips((data ?? []) as SipRow[]);
}
