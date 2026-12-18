/*
 * Tests for the built-in database pieces: the demo seed (src/lib/demoSeed.ts)
 * loads cleanly on top of every migration, and the PostgREST stand-in
 * (src/lib/postgrest.ts) answers the queries supabase-js sends.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { demoSeedSql } from "../src/lib/demoSeed";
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
