/*
 * Tests that a failed database read never passes for "nothing saved"
 * (src/lib/portfolioDb.ts, saveConsolidated in src/lib/brokerSync.ts). The
 * database is a stand-in for Supabase whose tables can be made to fail one at
 * a time: reading must then be an error, and a sync must save nothing, or the
 * brokers it couldn't look up would be recorded as sold.
 */
import { createRequire } from "node:module";
import type { Holding } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

process.env.SUPABASE_URL = "http://database.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.MIRADHANA_ALLOW_OPEN = "true";
process.env.MIRADHANA_DATA_SOURCES = "manual,indmoney-mcp";

// "server-only" throws outside Next.js; here it has nothing to guard.
const requireModule = createRequire(__filename);
const guardPath = requireModule.resolve("server-only");
requireModule.cache[guardPath] = { id: guardPath, filename: guardPath, loaded: true, exports: {} } as unknown as NodeJS.Module;

const savedRows: Record<string, unknown[]> = {
  snapshots: [{ id: "snapshot-1", taken_at: "2026-12-01T04:00:00.000Z", source: "brokers" }],
  holding_snapshots: [
    { kind: "stock", instrument_id: "GROWWCO", broker: "groww", name: "GROWWCO", category: "Stock", units: 10, invested: 1000, current: 1200, extra: null },
    { kind: "mf", instrument_id: "INF000TEST01", broker: "zerodha", name: "Test fund", category: "Equity", units: 5, invested: 500, current: 600, extra: null },
  ],
  sips: [{ fund_id: "INF000TEST01", fund: "Test fund", amount: 2000, status: "active", step_up: false }],
};
const broken = new Set<string>();
let refused = false;
let savedSnapshots: { payload: { stocks: { id: string }[] } }[] = [];

/** Answers supabase-js the way Supabase would, or with an error for a table in `broken`. */
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { pathname, searchParams } = new URL(request.url);
  const table = pathname.replace("/rest/v1/", "");
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (refused) return answer({ message: `permission denied for table ${table}`, code: "42501" }, 403);
  if (broken.has(table)) return answer({ message: "the database didn't answer", code: "unreachable" }, 503);
  if (table === "rpc/ingest_snapshot") {
    savedSnapshots.push((await request.json()) as (typeof savedSnapshots)[number]);
    return answer("snapshot-2");
  }
  // Nothing was seeded by the demo here.
  if (searchParams.get("source") === "eq.demo") return answer([]);
  return answer(savedRows[table] ?? []);
};

/** True when the call ends in an error. */
const fails = (call: Promise<unknown>) => call.then(() => false, () => true);

async function main() {
  const { knownSips, lastSnapshot, savedHoldings } = await import("../src/lib/portfolioDb");
  const { connectionViews, saveConsolidated } = await import("../src/lib/brokerSync");
  const user = "you@example.com";
  const fund = { id: "INF000TEST01", name: "Test fund", folio: "", category: "Equity", units: 6, avgNav: 100, lastNav: 120, invested: 600, current: 720 } as Holding;
  const sync = () => saveConsolidated(user, { reads: [{ broker: "zerodha", funds: [fund], stocks: [] }], sips: null });

  ok((await lastSnapshot(user))?.stocks[0]?.symbol === "GROWWCO", "with the database up, the saved portfolio is read");
  await sync();
  ok(savedSnapshots.length === 1 && savedSnapshots[0].payload.stocks.some((stock) => stock.id === "GROWWCO"), "a sync keeps the holdings of a broker it didn't read");

  refused = true;
  const reason = await lastSnapshot(user).then(() => "", (error: Error) => error.message);
  ok(reason.includes("Setup check"), "a database that refuses the server says who can fix it, not to try again");
  refused = false;

  for (const table of ["snapshots", "holding_snapshots"]) {
    broken.clear();
    broken.add(table);
    savedSnapshots = [];
    ok(await fails(lastSnapshot(user)), `${table} can't be read: loading the portfolio is an error, not an empty one`);
    ok(await fails(savedHoldings(user)), `${table} can't be read: the saved holdings are an error`);
    ok((await fails(sync())) && !savedSnapshots.length, `${table} can't be read: a sync fails and saves nothing`);
    ok(await fails(connectionViews(user)), `${table} can't be read: no broker is listed as holding nothing`);
  }

  broken.clear();
  broken.add("sips");
  savedSnapshots = [];
  ok(await fails(knownSips(user)), "sips can't be read: that is an error, not a person without SIPs");
  ok((await fails(sync())) && !savedSnapshots.length, "sips can't be read: a sync fails and saves nothing");

  broken.clear();
  savedRows.snapshots = [];
  ok((await lastSnapshot(user)) === null, "with the database up and nothing saved, there is no portfolio");

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main();
