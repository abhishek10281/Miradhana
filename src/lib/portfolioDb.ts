import "server-only";
import { db } from "@/lib/db";
import { NO_ACCESS, UNREACHABLE } from "@/lib/databaseUrl";
import type { PortfolioPayload, SipInfo, StockHolding } from "@/lib/portfolioData";
import type { Category, Holding } from "@/lib/types";
import { asBrokerId, brokerForSource, brokerParts, demoOnly, mergeFunds, mergeStocks, snapshotRows, type BrokerId } from "@/lib/brokers";
import { enabledDataSources } from "@/lib/config";
import { isDemoRequest } from "@/lib/demoRequest";
import { comparableSips, snapshotChanges, type ComparableHolding, type SavedPortfolio } from "@/lib/snapshotChanges";

/** The database didn't give the saved portfolio. Never the same as having none: nothing may be shown or saved as if it were empty. */
export class PortfolioUnreadable extends Error {
  constructor(cause: string, reason = "Your saved portfolio couldn't be read, so nothing is shown. Try again in a moment.") {
    super(reason, { cause });
  }
}

/** The data of a database answer. Throws {@link PortfolioUnreadable} when the read failed, because a failed read also comes back with no rows. A database that can't be reached comes with a sentence written for its owner, which is passed on; one that refuses the server needs its owner too, since trying again can't help. */
function readData<Data>(answer: { data: Data; error: { message: string; code?: string } | null }): Data {
  if (answer.error?.code === NO_ACCESS) throw new PortfolioUnreadable(answer.error.message, "The database won't let Miradhana read its tables. The owner can fix this: Setup check, in the account menu, says how.");
  if (answer.error) throw new PortfolioUnreadable(answer.error.message, answer.error.code === UNREACHABLE ? answer.error.message : undefined);
  return answer.data;
}

/** Reading and writing a user's portfolio in the database (shared by the API routes). */
export async function categoryOverrides(userId: string): Promise<Record<string, Category>> {
  const data = readData(await db()!.from("app_state").select("value").eq("user_id", userId).eq("key", "categoryOverrides").maybeSingle());
  return (data?.value as Record<string, Category>) ?? {};
}

/** A saved holding row. `broker` is missing on databases before migration 0010; it then comes from the snapshot's source. */
type HoldingRow = { kind: string; instrument_id: string; broker?: string | null; name: string; category: string; units: number; invested: number; current: number; extra: Record<string, unknown> | null };

/** The latest snapshot and its holding rows (every column, so it works before and after migration 0010). */
async function latestRows(userId: string): Promise<{ id: string; takenAt: string; source: string; rows: (HoldingRow & { broker: BrokerId })[] } | null> {
  const client = db()!;
  const last = readData(await client.from("snapshots").select("id, taken_at, source").eq("user_id", userId).order("taken_at", { ascending: false }).limit(1).maybeSingle());
  if (!last) return null;
  const data = readData(await client.from("holding_snapshots").select("*").eq("snapshot_id", last.id));
  const fallback = brokerForSource(last.source);
  return { id: last.id, takenAt: last.taken_at, source: last.source, rows: ((data ?? []) as HoldingRow[]).map((row) => ({ ...row, broker: row.broker ? asBrokerId(row.broker) : fallback })) };
}

/** The last saved state for a user: the latest snapshot's holdings (one per broker) and their saved SIP list (null before the first snapshot). */
async function savedPortfolio(userId: string): Promise<SavedPortfolio | null> {
  const latest = await latestRows(userId);
  if (!latest) return null;
  const sipRows = readData(await db()!.from("sips").select("fund_id, amount, status, step_up").eq("user_id", userId));
  return {
    takenAt: latest.takenAt,
    holdings: latest.rows.map((row) => ({ kind: row.kind as "mf" | "stock", id: row.instrument_id, broker: row.broker, units: Number(row.units), invested: Number(row.invested), current: Number(row.current) })),
    sips: (sipRows ?? []).map((row) => ({ fundId: row.fund_id, amount: Number(row.amount), status: row.status, stepUp: Boolean(row.step_up) })),
  };
}

/**
 * Save a snapshot only when something changed since the last one (see
 * src/lib/snapshotChanges.ts): holdings, units, money invested or SIPs at any
 * broker, or the value on a new day. Each holding is saved as one row per
 * broker part (`fallbackBroker` for holdings without parts). Returns whether
 * it saved and why.
 */
export async function maybeSnapshot(
  userId: string,
  now: Date,
  funds: Holding[],
  stocks: StockHolding[],
  sips: Record<string, SipInfo> | null,
  source: "kite" | "manual" | "brokers" = "kite",
  fallbackBroker: BrokerId = source === "manual" ? "manual" : "zerodha",
): Promise<{ saved: boolean; reasons: string[] }> {
  const client = db()!;
  const fetched: ComparableHolding[] = [
    ...funds.flatMap((fund) => brokerParts(fund, fallbackBroker).map((part) => ({ kind: "mf" as const, id: fund.id, broker: part.broker, units: part.units, invested: part.invested, current: part.current }))),
    ...stocks.flatMap((stock) => brokerParts(stock, fallbackBroker).map((part) => ({ kind: "stock" as const, id: stock.symbol, broker: part.broker, units: part.units, invested: part.invested, current: part.current }))),
  ];
  const reasons = snapshotChanges(await savedPortfolio(userId), fetched, sips ? comparableSips(sips) : null, now);
  if (!reasons.length) return { saved: false, reasons };
  const payload = {
    taken_at: now.toISOString(),
    source,
    funds: funds.flatMap((fund) => snapshotRows(fund, { id: fund.id, name: fund.name, category: fund.category, units: fund.units, invested: fund.invested, current: fund.current, extra: { folio: fund.folio, avgNav: fund.avgNav, lastNav: fund.lastNav } }, fallbackBroker)),
    stocks: stocks.flatMap((stock) => snapshotRows(stock, { id: stock.symbol, name: stock.symbol, category: stock.kind, units: stock.quantity, invested: stock.invested, current: stock.current, extra: { exchange: stock.exchange, isin: stock.isin, avgPrice: stock.avgPrice, lastPrice: stock.lastPrice, dayChangePct: stock.dayChangePct } }, fallbackBroker)),
    ...(sips ? { sips: Object.entries(sips).map(([id, value]) => ({ fund_id: id, fund: value.fund, amount: value.amount, status: value.status, step_up: value.stepUp })) } : {}),
  };
  const { error } = await client.rpc("ingest_snapshot", { p_user: userId, payload });
  if (error) throw new Error(error.message);
  return { saved: true, reasons };
}

const toNumber = (value: unknown) => Number(value ?? 0);

/** The latest saved holdings, one per fund or stock with a part per broker (empty before the first snapshot), and the source that snapshot was saved with (`demo` for the seeded demo). */
export async function savedHoldings(userId: string): Promise<{ takenAt: string | null; source: string | null; funds: Holding[]; stocks: StockHolding[] }> {
  const latest = await latestRows(userId);
  if (!latest) return { takenAt: null, source: null, funds: [], stocks: [] };
  const part = (row: HoldingRow & { broker: BrokerId }) => [{ broker: row.broker, units: toNumber(row.units), invested: toNumber(row.invested), current: toNumber(row.current) }];
  const funds: Holding[] = latest.rows
    .filter((row) => row.kind === "mf")
    .map((row) => ({ id: row.instrument_id, name: row.name, folio: String(row.extra?.folio ?? ""), category: row.category as Category, units: toNumber(row.units), avgNav: toNumber(row.extra?.avgNav), lastNav: toNumber(row.extra?.lastNav), invested: toNumber(row.invested), current: toNumber(row.current), brokers: part(row) }));
  const stocks: StockHolding[] = latest.rows
    .filter((row) => row.kind === "stock")
    .map((row) => ({ symbol: row.instrument_id, exchange: String(row.extra?.exchange ?? "NSE"), isin: String(row.extra?.isin ?? ""), kind: row.category, quantity: toNumber(row.units), avgPrice: toNumber(row.extra?.avgPrice), lastPrice: toNumber(row.extra?.lastPrice), invested: toNumber(row.invested), current: toNumber(row.current), dayChangePct: toNumber(row.extra?.dayChangePct), brokers: part(row) }));
  return { takenAt: latest.takenAt, source: latest.source, funds: mergeFunds(funds), stocks: mergeStocks(stocks) };
}

/** The latest saved snapshot, used when no broker is read live. `madeUp` marks the demo's portfolio where a real save will replace it (not on the public demo or `/demo`, where it stays). */
export async function lastSnapshot(userId: string): Promise<Omit<PortfolioPayload, "kite"> | null> {
  const [saved, sips, demoVisitor] = await Promise.all([savedHoldings(userId), knownSips(userId), isDemoRequest()]);
  if (!saved.takenAt) return null;
  const makesWay = saved.source === "demo" && !demoVisitor && !demoOnly(enabledDataSources());
  return { source: "saved", asOf: saved.takenAt, funds: saved.funds, stocks: saved.stocks, sips, ...(makesWay ? { madeUp: true } : {}) };
}

type SipRow = { fund_id: string; fund: string | null; amount: number; status: string; step_up: boolean | null };
function toSips(rows: SipRow[]): Record<string, SipInfo> {
  const sips: Record<string, SipInfo> = {};
  for (const sipRow of rows) sips[sipRow.fund_id] = { fund: sipRow.fund ?? sipRow.fund_id, amount: sipRow.status === "active" ? toNumber(sipRow.amount) : 0, status: sipRow.status === "active" ? "active" : "paused", stepUp: Boolean(sipRow.step_up), pausedAmount: sipRow.status === "paused" ? toNumber(sipRow.amount) || undefined : undefined };
  return sips;
}

/** SIPs last seen from Kite Connect (or a CSV import), kept for reads that have no SIP list (MCP, uploads). */
export async function knownSips(userId: string) {
  const data = readData(await db()!.from("sips").select("fund_id, fund, amount, status, step_up").eq("user_id", userId).neq("status", "stopped"));
  return toSips((data ?? []) as SipRow[]);
}
