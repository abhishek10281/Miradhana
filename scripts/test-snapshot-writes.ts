/*
 * Saving a snapshot must leave the same rows on every database. Runs the same
 * payloads through the Postgres function `ingest_snapshot` and through
 * src/lib/snapshotWrites.ts, which the other databases use, and compares
 * everything saved after each one.
 */
import { PGlite } from "@electric-sql/pglite";
import { readMigrations } from "../src/lib/migrationFiles";
import { snapshotWrites, type SavedHoldingRow, type SavedSipRow, type SnapshotPayload } from "../src/lib/snapshotWrites";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

type Rows = Record<string, unknown>[];
const user = "you@example.com";
const fund = (id: string, invested: number, units: number, broker?: string) => ({ id, name: `Fund ${id}`, category: "Equity", units, invested, current: invested * 1.1, ...(broker ? { broker } : {}), extra: { folio: "1/2", avgNav: 10.123 } });
const sip = (id: string, amount: number, status?: string, stepUp?: boolean) => ({ fund_id: id, fund: `Fund ${id}`, amount, ...(status ? { status } : {}), ...(stepUp === undefined ? {} : { step_up: stepUp }) });

/** Payloads in order, a day apart: what brokers and uploads send over a portfolio's life. */
const PAYLOADS: [string, SnapshotPayload][] = [
  ["first snapshot, with a holding of nothing", { source: "kite", funds: [fund("A", 1000.55, 10.123), fund("B", 0, 0)], stocks: [{ id: "S", name: "S", units: 4, invested: 400, current: 480 }], sips: [sip("A", 500), sip("B", 0)] }],
  ["more money, a second broker, a new SIP", { source: "brokers", funds: [fund("A", 1500.55, 14.9, "zerodha"), fund("A", 200, 2, "groww"), fund("B", 0.5, 0.05, "zerodha")], stocks: [{ id: "S", name: "S", broker: "zerodha", units: 4, invested: 400, current: 390 }], sips: [sip("A", 750, "active", true), sip("B", 0, "paused"), sip("C", 100)] }],
  ["money out, a holding gone, SIPs paused and cancelled", { source: "brokers", funds: [fund("A", 900.1, 9, "zerodha")], stocks: [], sips: [sip("A", 750, "paused", false)] }],
  ["no SIP list leaves the SIPs alone", { source: "manual", funds: [fund("A", 900.1, 9)] }],
  ["an empty broker name, and a SIP back on", { source: "kite", funds: [fund("A", 1000, 10, "")], stocks: [], sips: [sip("A", 750, "active"), sip("C", 50, "active")] }],
  ["an empty SIP list cancels them all", { source: "kite", funds: [], stocks: [], sips: [] }],
];

/** A value as it is kept: times in one form, numbers to the 12 decimals the columns have. */
const kept = (column: string, value: unknown) => (["at", "taken_at", "updated_at"].includes(column) ? new Date(value as string).toISOString() : typeof value === "number" ? Number(value.toFixed(12)) : value);

/** What a database holds, without the parts that differ by nature (ids and creation times), in a fixed order. */
const comparable = (rows: Rows) =>
  rows
    .map((row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([column]) => !["id", "snapshot_id", "created_at"].includes(column)).map(([column, value]) => [column, kept(column, value)]).sort())))
    .sort();

async function main() {
  const database = new PGlite({ parsers: { 1700: (text: string) => Number(text), 20: (text: string) => Number(text) } });
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`create role ${role}`);
  for (const migration of readMigrations()) await database.exec(migration.sql);
  const saved = { snapshots: [] as Rows, holding_snapshots: [] as Rows, investments: [] as Rows, sip_events: [] as Rows, sips: new Map<string, Record<string, unknown>>() };
  let lastId: string | null = null;
  for (const [index, [title, payload]] of PAYLOADS.entries()) {
    const dated = { ...payload, taken_at: `2026-12-0${index + 1}T10:00:00.000Z` };
    await database.query("select ingest_snapshot($1, $2)", [user, JSON.stringify(dated)]);
    const writes = snapshotWrites({
      userId: user,
      snapshotId: String(index),
      now: new Date(),
      payload: dated,
      previous: lastId === null ? null : (saved.holding_snapshots.filter((row) => row.snapshot_id === lastId) as unknown as SavedHoldingRow[]),
      savedSips: [...saved.sips.values()] as unknown as SavedSipRow[],
    });
    lastId = String(index);
    saved.snapshots.push(writes.snapshot);
    saved.holding_snapshots.push(...writes.holdings);
    saved.investments.push(...writes.investments);
    saved.sip_events.push(...writes.sipEvents);
    for (const row of writes.sips) saved.sips.set(String(row.fund_id), row);
    const differing: string[] = [];
    for (const table of ["snapshots", "holding_snapshots", "investments", "sip_events", "sips"] as const) {
      const expected = comparable((await database.query(`select * from ${table}`)).rows as Rows);
      const actual = comparable(table === "sips" ? [...saved.sips.values()] : saved[table]);
      if (JSON.stringify(expected) !== JSON.stringify(actual)) differing.push(`${table}: ${JSON.stringify(expected.filter((row) => !actual.includes(row)))} but got ${JSON.stringify(actual.filter((row) => !expected.includes(row)))}`);
    }
    ok(!differing.length, `${title}${differing.length ? `\n    ${differing.join("\n    ")}` : ""}`);
  }
  try {
    snapshotWrites({ userId: "", snapshotId: "x", now: new Date(), payload: {}, previous: null, savedSips: [] });
    ok(false, "a snapshot needs a person");
  } catch {
    ok(true, "a snapshot needs a person");
  }
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main();
