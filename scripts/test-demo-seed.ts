/*
 * Tests for the built-in database pieces: the demo seed (src/lib/demoSeed.ts)
 * loads cleanly on top of every migration, the PostgREST stand-in
 * (src/lib/postgrest.ts) answers the queries supabase-js sends, and the
 * demo's stocks and funds can be dropped without touching real rows.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { demoSeedSql, dropDemoHoldings } from "../src/lib/demoSeed";
import { handleRest, readSchema, whereClause, type SqlRunner } from "../src/lib/postgrest";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

/** Loads every migration and the demo seed into an in-memory Postgres, then queries it through the PostgREST stand-in. */
async function main() {
  const user = "you@example.com";
  const today = new Date(2027, 2, 18);
  const database = new PGlite({ parsers: { 1700: (text: string) => Number(text), 20: (text: string) => Number(text) } });
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$;`);
  const folder = join(process.cwd(), "supabase/migrations");
  const files = readdirSync(folder).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) await database.exec(readFileSync(join(folder, name), "utf8"));
  // Migrations are re-runnable: applying them twice must work (the built-in database does this on every start).
  for (const name of files) await database.exec(readFileSync(join(folder, name), "utf8"));
  ok(true, `${files.length} migrations apply twice`);

  const statements = demoSeedSql(user, today);
  for (const statement of statements) await database.exec(statement);
  ok(statements.length > 50, `demo seed: ${statements.length} statements load`);
  const count = async (sql: string) => Number((await database.query<{ count: number }>(sql, [user])).rows[0].count);
  ok((await count("select count(*) from snapshots where user_id = $1")) === 5, "five monthly snapshots");
  ok((await count("select count(*) from sips where user_id = $1 and status = 'active'")) === 4, "four running SIPs");
  ok((await count("select count(*) from stock_trades where user_id = $1")) === 16 && (await count("select count(*) from mf_plans where user_id = $1")) === 2, "trades and SWP/STP plans");
  ok((await count("select count(*) from budget_transactions where user_id = $1 and occurred_on > '2027-03-18'")) === 0, "no statement line dated after today");
  ok((await count("select count(*) from snapshots where user_id = $1 and taken_at > now() + interval '1 year'")) === 0, "snapshots are in the past relative to the seed date");
  const latestBrokers = await database.query<{ instrument_id: string; broker: string }>(
    "select instrument_id, broker from holding_snapshots where snapshot_id = (select id from snapshots where user_id = $1 order by taken_at desc limit 1) order by instrument_id, broker",
    [user],
  );
  const demoBrokers = new Set(latestBrokers.rows.map((row) => row.broker));
  ok(["zerodha", "groww", "angelone"].every((broker) => demoBrokers.has(broker)) && demoBrokers.size === 3, "demo holdings sit at Zerodha, Groww and Angel One");
  ok(latestBrokers.rows.filter((row) => row.instrument_id === "INF000DEMO01").map((row) => row.broker).join(",") === "groww,zerodha", "the flexi cap fund is two rows, one per broker");
  ok((await count("select count(distinct broker) from stock_trades where user_id = $1")) === 3, "demo trades carry their brokers");
  const allSql = statements.join("\n");
  ok(!/@(?!example\.com)[a-z0-9-]+\.(com|in|org)/i.test(allSql.replace(/@upi/g, "")), "no email address other than example.com");

  // --- the PostgREST stand-in
  const runner = database as unknown as SqlRunner;
  const schema = await readSchema(runner);
  const rest = (path: string, init?: RequestInit) => handleRest(runner, schema, new Request(`http://embedded.test/rest/v1/${path}`, init));
  const listed = (await (await rest(`snapshots?select=id,taken_at&user_id=eq.${encodeURIComponent(user)}&order=taken_at.desc&limit=1`)).json()) as { id: string; taken_at: string }[];
  ok(listed.length === 1 && listed[0].taken_at.startsWith("2027-03-05"), "select with filter, order and limit");
  const single = await rest(`app_state?select=value&user_id=eq.${encodeURIComponent(user)}&key=eq.targetSplit`, { headers: { accept: "application/vnd.pgrst.object+json" } });
  ok(single.status === 200 && ((await single.json()) as { value: { Equity: number } }).value.Equity === 70, "single row as an object, jsonb parsed");
  const upsert = await rest("app_state?on_conflict=user_id,key", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify([{ user_id: user, key: "hiddenModules", value: ["tax"] }]) });
  ok(upsert.status === 200 && ((await upsert.json()) as { value: string[] }[])[0].value[0] === "tax", "upsert stores JSON values");
  const missing = await rest("no_such_table?select=*");
  ok(missing.status === 400 && ((await missing.json()) as { message: string }).message.includes("does not exist"), "database errors come back as 400 with the message");
  const args: unknown[] = [];
  ok(whereClause([["status", "in.(active,paused)"], ["amount", "gte.100"], ["select", "*"]], args) === ' where "status"::text in ($1, $2) and "amount" >= $3' && args.length === 3, "whereClause: in and range filters, reserved parameters skipped");
  let refused = false;
  try {
    whereClause([["bad name", "eq.1"]], []);
  } catch {
    refused = true;
  }
  ok(refused, "identifiers other than plain names are refused");

  // --- the first real save drops the demo's stocks and funds, and only those
  await database.query("select ingest_snapshot($1, $2::jsonb)", [user, JSON.stringify({ taken_at: "2027-03-18T10:00:00+05:30", source: "kite", funds: [{ id: "INF999REAL01", name: "REAL FUND", category: "Equity", units: 10, invested: 1000, current: 1100, broker: "zerodha" }], stocks: [] })]);
  await database.query("insert into sips (user_id, fund_id, fund, amount) values ($1, 'INF999REAL01', 'REAL FUND', 1000)", [user]);
  await database.query("insert into stock_trades (user_id, trade_key, symbol, transaction_type, quantity, price, traded_on) values ($1, 'NSE:2027-03-01:99990001', 'INFY', 'BUY', 1, 1500, '2027-03-01')", [user]);
  await database.query("insert into mf_orders (user_id, order_key, source, fund_id, transaction_type, traded_on) values ($1, 'real-order-1', 'kite', 'INF999REAL01', 'BUY', '2027-03-01')", [user]);
  const budgetLines = await count("select count(*) from budget_transactions where user_id = $1");
  const settingsRows = await count("select count(*) from app_state where user_id = $1");
  const local = createClient("http://embedded.test", "test", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => handleRest(runner, schema, new Request(input, init)) } });
  ok(await dropDemoHoldings(local, user), "dropDemoHoldings: finds the demo and drops it");
  ok((await count("select count(*) from snapshots where user_id = $1")) === 1 && (await count("select count(*) from snapshots where user_id = $1 and source = 'demo'")) === 0, "dropDemoHoldings: every demo snapshot goes; the real one stays");
  ok((await count("select count(*) from holding_snapshots h join snapshots s on s.id = h.snapshot_id where s.user_id = $1 and h.instrument_id like 'INF000DEMO%'")) === 0 && (await count("select count(*) from investments where user_id = $1 and instrument_id like 'INF000DEMO%'")) === 0, "dropDemoHoldings: no made-up holding or money move is left");
  ok((await count("select count(*) from sips where user_id = $1")) === 1 && (await count("select count(*) from sip_events where user_id = $1 and fund_id like 'INF000DEMO%'")) === 0, "dropDemoHoldings: demo SIPs and their history go; the real SIP stays");
  ok((await count("select count(*) from stock_trades where user_id = $1")) === 1 && (await count("select count(*) from mf_orders where user_id = $1")) === 1, "dropDemoHoldings: demo trades and fund orders go; the real ones stay");
  ok((await count("select count(*) from mf_plans where user_id = $1")) === 0 && (await count("select count(*) from mf_plan_transactions where user_id = $1")) === 0, "dropDemoHoldings: the demo SWP and STP go with their instalments");
  ok((await count("select count(*) from budget_transactions where user_id = $1")) === budgetLines && (await count("select count(*) from app_state where user_id = $1")) === settingsRows && budgetLines > 0, "dropDemoHoldings: budget and settings are left alone");
  ok(!(await dropDemoHoldings(local, user)), "dropDemoHoldings: a second call finds no demo and does nothing");

  await brokerBackfill(folder, files);
}

/**
 * Migration 0010 on a database that already has snapshots: Kite rows become
 * Zerodha, manual and CSV rows Manual, and afterwards the same fund at two
 * brokers is stored as two rows with its money moves tagged per broker.
 */
async function brokerBackfill(folder: string, files: string[]) {
  const user = "you@example.com";
  const database = new PGlite({ parsers: { 1700: (text: string) => Number(text), 20: (text: string) => Number(text) } });
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$;`);
  const brokersFile = files.find((name) => name.startsWith("0010_"));
  ok(Boolean(brokersFile), "migration 0010 adds brokers");
  for (const name of files.filter((file) => file < (brokersFile ?? ""))) await database.exec(readFileSync(join(folder, name), "utf8"));
  const fund = (current: number) => ({ id: "INF000DEMO01", name: "SUNRISE FLEXI CAP FUND", category: "Equity", units: 10, invested: 1000, current });
  const ingest = (payload: unknown) => database.query("select ingest_snapshot($1, $2::jsonb)", [user, JSON.stringify(payload)]);
  await ingest({ taken_at: "2026-10-05T10:00:00+05:30", source: "kite", funds: [fund(1100)], stocks: [] });
  await ingest({ taken_at: "2026-11-05T10:00:00+05:30", source: "manual", funds: [fund(1200)], stocks: [] });
  const migration = readFileSync(join(folder, brokersFile!), "utf8");
  await database.exec(migration);
  await database.exec(migration);
  const backfilled = await database.query<{ source: string; broker: string }>("select s.source, h.broker from holding_snapshots h join snapshots s on s.id = h.snapshot_id order by s.taken_at");
  ok(backfilled.rows.map((row) => `${row.source}:${row.broker}`).join(" ") === "kite:zerodha manual:manual", "0010 backfills Kite rows as Zerodha and manual rows as Manual (and runs twice)");
  const movedBrokers = await database.query<{ broker: string }>("select broker from investments order by at");
  ok(movedBrokers.rows.every((row) => row.broker === "zerodha" || row.broker === "manual") && movedBrokers.rows.length > 0, "0010 backfills money moves by snapshot source");
  await ingest({
    taken_at: "2026-12-05T10:00:00+05:30",
    source: "brokers",
    funds: [
      { ...fund(1300), broker: "zerodha" },
      { ...fund(700), invested: 600, broker: "groww" },
    ],
    stocks: [],
  });
  const split = await database.query<{ broker: string; current: number }>("select broker, current from holding_snapshots where snapshot_id = (select id from snapshots order by taken_at desc limit 1) order by broker");
  ok(split.rows.map((row) => `${row.broker}:${row.current}`).join(" ") === "groww:700 zerodha:1300", "one fund at two brokers is two rows");
  const growwMove = await database.query<{ type: string; amount: number }>("select type, amount from investments where broker = 'groww'");
  ok(growwMove.rows.length === 1 && growwMove.rows[0].type === "invest" && growwMove.rows[0].amount === 600, "a new broker's holding is new money at that broker");
}

main()
  .then(() => {
    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
