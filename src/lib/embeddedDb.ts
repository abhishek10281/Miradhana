import "server-only";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LOCAL_USER, enabledDataSources } from "@/lib/config";
import { createClient } from "@supabase/supabase-js";
import { demoSeedSql, dropDemoHoldings } from "@/lib/demoSeed";
import { handleRest, readSchema, type RestSchema, type SqlRunner } from "@/lib/postgrest";

/**
 * The built-in database: real Postgres (PGlite, WebAssembly) inside the app
 * process, so Miradhana runs with no database to set up. Kept in memory by
 * default, or in the folder `MIRADHANA_DATA_DIR` names so it survives
 * restarts. Every migration is applied on start (they're re-runnable) and,
 * with the demo data source on, a fresh database gets the demo portfolio;
 * with it off, a saved database loses the demo's made-up stocks and funds.
 * supabase-js talks to it through `embeddedFetch`, so the rest of the app
 * can't tell it from Supabase.
 */
interface Embedded {
  database: SqlRunner & { exec: (sql: string) => Promise<unknown> };
  schema: RestSchema;
}

// One instance per server process, shared by every route bundle (Next.js may load this module more than once).
const GLOBAL_KEY = Symbol.for("miradhana.embeddedDb");
type GlobalWithDb = typeof globalThis & { [GLOBAL_KEY]?: Promise<Embedded> };

/** The migration files, in order. */
function migrations(): { name: string; sql: string }[] {
  const folder = join(process.cwd(), "supabase/migrations");
  return readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(folder, name), "utf8") }));
}

async function start(): Promise<Embedded> {
  const { PGlite } = await import("@electric-sql/pglite");
  // numeric and bigint come back as JSON numbers, like PostgREST
  const parsers = { 1700: (text: string) => Number(text), 20: (text: string) => Number(text) };
  const folder = process.env.MIRADHANA_DATA_DIR;
  const database = folder ? new PGlite(folder, { parsers }) : new PGlite({ parsers });
  // Supabase's built-in roles, referenced by grants in the migrations.
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$;`);
  for (const migration of migrations()) {
    await database.exec(migration.sql);
    await database.query("insert into schema_migrations (filename) select $1 where to_regclass('schema_migrations') is not null on conflict do nothing", [migration.name]).catch(() => undefined);
  }
  const runner = database as unknown as SqlRunner;
  if (enabledDataSources().includes("demo")) {
    const existing = await database.query<{ count: number }>("select count(*)::int as count from snapshots where user_id = $1", [LOCAL_USER.email]);
    if (!existing.rows[0]?.count) for (const statement of demoSeedSql(LOCAL_USER.email)) await database.exec(statement);
  } else {
    // The demo was switched off: a saved database (MIRADHANA_DATA_DIR) loses the made-up stocks and funds it seeded.
    const schema = await readSchema(runner);
    const local = createClient("http://embedded.miradhana.local", "embedded", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => handleRest(runner, schema, new Request(input, init)) } });
    await dropDemoHoldings(local, LOCAL_USER.email);
  }
  return { database: database as unknown as Embedded["database"], schema: await readSchema(runner) };
}

/** The built-in database, started on first use. */
function embedded(): Promise<Embedded> {
  const holder = globalThis as GlobalWithDb;
  holder[GLOBAL_KEY] ??= start().catch((error) => {
    delete holder[GLOBAL_KEY];
    throw error;
  });
  return holder[GLOBAL_KEY];
}

/** A `fetch` for supabase-js that answers PostgREST requests from the built-in database. */
export async function embeddedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const { database, schema } = await embedded();
  return handleRest(database, schema, new Request(input, init));
}
