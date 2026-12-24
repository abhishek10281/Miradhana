/**
 * Saving a portfolio snapshot, as plain rows: the same steps as the Postgres
 * function `ingest_snapshot` (supabase/migrations/0010_brokers.sql), for
 * databases that don't have it. Pure: it gets what is saved now and answers
 * with every row to write. scripts/test-snapshot-writes.ts runs both on the
 * same payloads and fails when they differ, so change them together.
 */

/** One holding of a snapshot, as saved. */
export interface SavedHoldingRow {
  kind: string;
  instrument_id: string;
  broker: string;
  name: string;
  category: string | null;
  units: number;
  invested: number;
  current: number;
  extra: unknown;
}

/** One SIP, as saved. */
export interface SavedSipRow {
  fund_id: string;
  fund: string | null;
  amount: number;
  status: string;
  step_up: boolean;
}

type PayloadItem = Record<string, unknown>;

/** What `ingest_snapshot` takes. */
export interface SnapshotPayload {
  taken_at?: string;
  source?: string;
  funds?: PayloadItem[];
  stocks?: PayloadItem[];
  sips?: PayloadItem[];
}

/** Every row a snapshot adds. `sips` replace the ones saved for the same fund. */
export interface SnapshotWrites {
  snapshot: Record<string, unknown>;
  holdings: Record<string, unknown>[];
  investments: Record<string, unknown>[];
  sipEvents: Record<string, unknown>[];
  sips: Record<string, unknown>[];
}

const text = (value: unknown) => (value === undefined || value === null ? null : String(value));
const number = (value: unknown) => Number(value ?? 0);

/** Adds rupees or units without the tiny errors of floating point (12 decimals, as the columns keep). */
const exact = (value: number) => Number(value.toFixed(12));
const total = (rows: SavedHoldingRow[], kind: string, column: "invested" | "current") => exact(rows.filter((row) => row.kind === kind).reduce((sum, row) => sum + row[column], 0));

const DEFAULT_BROKER: Record<string, string> = { kite: "zerodha", demo: "demo" };

/**
 * The rows to write for a payload. `previous` is the holdings of the last
 * snapshot before this one, or null when there is none; `savedSips` is every
 * SIP saved for this person, stopped ones included.
 */
export function snapshotWrites(input: { userId: string; snapshotId: string; now: Date; payload: SnapshotPayload; previous: SavedHoldingRow[] | null; savedSips: SavedSipRow[] }): SnapshotWrites {
  const { userId, snapshotId, payload, previous, savedSips } = input;
  if (!userId) throw new Error("user required");
  const takenAt = payload.taken_at ?? input.now.toISOString();
  const source = payload.source ?? "kite";
  const read = (kind: string, items: PayloadItem[] | undefined): SavedHoldingRow[] =>
    (items ?? []).map((item) => ({
      kind,
      instrument_id: text(item.id)!,
      broker: text(item.broker) || (DEFAULT_BROKER[source] ?? "manual"),
      name: text(item.name)!,
      category: text(item.category),
      units: number(item.units),
      invested: number(item.invested),
      current: number(item.current),
      extra: item.extra ?? null,
    }));
  const holdings = [...read("mf", payload.funds), ...read("stock", payload.stocks)];

  // Money in / out: compare invested per holding and broker with the previous snapshot.
  const keyOf = (row: SavedHoldingRow) => JSON.stringify([row.kind, row.instrument_id, row.broker]);
  const before = new Map((previous ?? []).map((row) => [keyOf(row), row]));
  const after = new Map(holdings.map((row) => [keyOf(row), row]));
  const investments = [...new Set([...after.keys(), ...before.keys()])].flatMap((key) => {
    const [next, last] = [after.get(key), before.get(key)];
    const amount = exact((next?.invested ?? 0) - (last?.invested ?? 0));
    if (previous && Math.abs(amount) < 1) return [];
    const { kind, instrument_id, name, broker } = (next ?? last)!;
    const type = !previous ? "opening" : !next ? "exit" : amount >= 0 ? "invest" : "withdraw";
    return [{ user_id: userId, snapshot_id: snapshotId, at: takenAt, kind, instrument_id, name, type, amount, units_delta: exact((next?.units ?? 0) - (last?.units ?? 0)), broker }];
  });

  // SIP book: log what changed, then store the new state. The very first list is a baseline, so existing SIPs don't show as "started".
  const known = new Map(savedSips.map((row) => [row.fund_id, row]));
  const sipEvents: Record<string, unknown>[] = [];
  const log = (fundId: string, fund: string | null, event: string, oldAmount: number | null, newAmount: number) => sipEvents.push({ user_id: userId, at: takenAt, fund_id: fundId, fund, event, old_amount: oldAmount, new_amount: newAmount });
  const sips = new Map<string, Record<string, unknown>>();
  for (const item of payload.sips ?? []) {
    const fundId = text(item.fund_id)!;
    const fund = text(item.fund);
    const amount = number(item.amount);
    const status = text(item.status) ?? (amount > 0 ? "active" : "stopped");
    const stepUp = item.step_up === true || item.step_up === "true";
    const old = known.get(fundId);
    if (!old) {
      if (savedSips.length && (amount > 0 || status === "paused")) log(fundId, fund, status === "paused" ? "paused" : "started", null, amount);
    } else {
      if (old.status !== status) log(fundId, fund, status === "paused" || status === "stopped" ? status : old.status === "paused" ? "resumed" : "started", old.amount, amount);
      else if (old.amount !== amount) log(fundId, fund, "amount_changed", old.amount, amount);
      if (old.step_up !== stepUp) log(fundId, fund, stepUp ? "step_up_on" : "step_up_off", old.amount, amount);
    }
    known.set(fundId, { fund_id: fundId, fund, amount, status, step_up: stepUp });
    sips.set(fundId, { user_id: userId, fund_id: fundId, fund, amount, status, step_up: stepUp, updated_at: takenAt });
  }
  // SIPs that disappeared from the list were cancelled.
  if (payload.sips)
    for (const old of known.values()) {
      if (sips.has(old.fund_id) || old.status === "stopped") continue;
      log(old.fund_id, old.fund, "stopped", old.amount, 0);
      sips.set(old.fund_id, { user_id: userId, fund_id: old.fund_id, fund: old.fund, amount: 0, status: "stopped", step_up: old.step_up, updated_at: takenAt });
    }

  return {
    snapshot: { id: snapshotId, user_id: userId, taken_at: takenAt, source, mf_invested: total(holdings, "mf", "invested"), mf_current: total(holdings, "mf", "current"), stocks_invested: total(holdings, "stock", "invested"), stocks_current: total(holdings, "stock", "current") },
    holdings: holdings.map((row) => ({ snapshot_id: snapshotId, ...row })),
    investments,
    sipEvents,
    sips: [...sips.values()],
  };
}
