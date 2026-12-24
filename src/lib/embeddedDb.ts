import "server-only";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DEMO_USER, LOCAL_USER, enabledDataSources } from "@/lib/config";
import { createClient } from "@supabase/supabase-js";
import { demoSeedSql, dropDemoHoldings } from "@/lib/demoSeed";
import { handleRest, readSchema, type RestSchema, type SqlRunner } from "@/lib/postgrest";

/**
 * The built-in database: real Postgres (PGlite, WebAssembly) inside the app
 * process, so Miradhana runs with no database to set up. Kept in memory by
 * default, or in the folder `MIRADHANA_DATA_DIR` names so it survives
 * restarts. Migrations it has no record of are applied on start and,
 * with the demo data source on, a fresh database gets the demo portfolio;
 * with it off, a saved database loses the demo's made-up stocks and funds.
 * supabase-js talks to it through `embeddedFetch`, so the rest of the app
 * can't tell it from Supabase.
 *
 * There can be two: the install's own (`install`), and the one behind `/demo`
 * (`demo`), which is always in memory and only ever holds the made-up person.
 */
type DatabaseName = "install" | "demo";

/** A running built-in database and the shape of its tables. */
interface Embedded {
  database: SqlRunner & { exec: (sql: string) => Promise<unknown> };
  schema: RestSchema;
}

// One instance per server process, shared by every route bundle (Next.js may load this module more than once).
const GLOBAL_KEY = Symbol.for("miradhana.embeddedDb");
type GlobalWithDb = typeof globalThis & { [GLOBAL_KEY]?: Partial<Record<DatabaseName, Promise<Embedded>>> };

/** The migration files, in order. */
function migrations(): { name: string; sql: string }[] {
  const folder = join(process.cwd(), "supabase/migrations");
  return readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(folder, name), "utf8") }));
}

/** The migrations a saved database has a record of; none for a fresh one, whose record starts with migration 0005. */
async function recordedMigrations(database: { query: <Row>(sql: string) => Promise<{ rows: Row[] }> }): Promise<Set<string>> {
  const { rows: ledger } = await database.query<{ name: string | null }>("select to_regclass('schema_migrations')::text as name");
  if (!ledger[0]?.name) return new Set();
  const { rows } = await database.query<{ filename: string }>("select filename from schema_migrations");
  return new Set(rows.map((row) => row.filename));
}

async function start(name: DatabaseName): Promise<Embedded> {
  const { PGlite } = await import("@electric-sql/pglite");
  // numeric and bigint come back as JSON numbers, like PostgREST
  const parsers = { 1700: (text: string) => Number(text), 20: (text: string) => Number(text) };
  const folder = name === "demo" ? undefined : process.env.MIRADHANA_DATA_DIR;
  const database = folder ? new PGlite(folder, { parsers }) : new PGlite({ parsers });
  // Supabase's built-in roles, referenced by grants in the migrations.
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$;`);
  const recorded = await recordedMigrations(database);
  for (const migration of migrations()) {
    // A saved database already has these. Running an old one again could undo what a later one changed.
    if (recorded.has(migration.name)) continue;
    await database.exec(migration.sql);
    await database.query("insert into schema_migrations (filename) select $1 where to_regclass('schema_migrations') is not null on conflict do nothing", [migration.name]).catch(() => undefined);
  }
  const runner = database as unknown as SqlRunner;
  if (name === "demo") {
    for (const statement of demoSeedSql(DEMO_USER.email)) await database.exec(statement);
  } else if (enabledDataSources().includes("demo")) {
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

/** One of the built-in databases, started on first use. */
function embedded(name: DatabaseName): Promise<Embedded> {
  const running = ((globalThis as GlobalWithDb)[GLOBAL_KEY] ??= {});
  return (running[name] ??= start(name).catch((error) => {
    delete running[name];
    throw error;
  }));
}

/** A `fetch` for supabase-js that answers PostgREST requests from the built-in database `name`. */
export async function embeddedFetch(input: RequestInfo | URL, init: RequestInit | undefined, name: DatabaseName): Promise<Response> {
  const { database, schema } = await embedded(name);
  return handleRest(database, schema, new Request(input, init));
}
