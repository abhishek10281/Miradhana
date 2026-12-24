import "server-only";
import { lookup } from "node:dns/promises";
import postgres, { type Sql } from "postgres";
import { decrypt } from "@/lib/crypto";
import { environmentDatabase, openOnPurpose } from "@/lib/config";
import { readSavedDatabase, savedDatabaseVersion } from "@/lib/databaseFile";
import { connectionProblem, destinationProblem, parseDatabaseUrl, type DatabaseSettings } from "@/lib/databaseUrl";
import { handleRest, readSchema, type RestSchema, type SqlRunner } from "@/lib/postgrest";
import { DATABASE_CONTEXT } from "@/lib/secretColumns";

/**
 * Your own Postgres, reached by connection string: MIRADHANA_DATABASE_URL, or
 * the one saved in Settings → Database. supabase-js talks to it through
 * `postgresFetch` and the same small PostgREST translator the built-in
 * database uses, so the rest of the app can't tell them apart.
 */

/** A problem worth showing as it is: written by Miradhana, with nothing secret in it. */
export class DatabaseProblem extends Error {}

const asNumber = { serialize: (value: unknown) => String(value), parse: (text: string) => Number(text) };

/**
 * Opens a client for these settings. The host name is looked up once here and
 * every address it has is checked; the connection then goes to those
 * addresses and no others, so a name that later points somewhere else changes
 * nothing. Over TLS the certificate must be valid for the name that was typed.
 */
export async function openDatabase(settings: DatabaseSettings, options: { allowPrivate: boolean; connections: number; queryTimeout: number }): Promise<Sql> {
  let addresses: string[];
  try {
    addresses = (await lookup(settings.host, { all: true })).map((found) => found.address);
  } catch (error) {
    throw new DatabaseProblem(connectionProblem(error));
  }
  const problem = destinationProblem(addresses, { allowPrivate: options.allowPrivate, encrypted: settings.encrypted });
  if (problem) throw new DatabaseProblem(problem);
  return postgres({
    host: addresses,
    port: addresses.map(() => settings.port),
    database: settings.database,
    user: settings.user,
    password: settings.password,
    ssl: settings.encrypted ? { rejectUnauthorized: true, host: settings.host, servername: /^[\d.]+$|:/.test(settings.host) ? undefined : settings.host, ca: settings.certificate } : false,
    // Named statements don't work through a transaction pooler such as Supabase's.
    prepare: false,
    max: options.connections,
    connect_timeout: 8,
    idle_timeout: 30,
    query_timeout: options.queryTimeout,
    connection: { application_name: "miradhana" },
    onnotice: () => {},
    types: {
      // As PostgREST answers them: plain numbers. JSON arrives here already written as text.
      numeric: { to: 1700, from: [1700], ...asNumber },
      bigint: { to: 20, from: [20], ...asNumber },
      json: { to: 114, from: [114, 3802], serialize: (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value)), parse: (text: string) => JSON.parse(text) },
    },
  }) as unknown as Sql;
}

/** The connection this install uses, or null when it has none. Throws a DatabaseProblem when it can't be read. */
export function currentDatabase(): { settings: DatabaseSettings; from: "environment" | "settings"; version: string } | null {
  const named = environmentDatabase();
  if (named === "supabase") return null;
  if (named === "postgres") {
    const parsed = parseDatabaseUrl(process.env.MIRADHANA_DATABASE_URL!, process.env.MIRADHANA_DATABASE_CA?.replace(/\\n/g, "\n"));
    if ("problem" in parsed) throw new DatabaseProblem(`MIRADHANA_DATABASE_URL: ${parsed.problem}`);
    return { settings: parsed.settings, from: "environment", version: "environment" };
  }
  const version = savedDatabaseVersion();
  if (!version) return null;
  try {
    return { settings: JSON.parse(decrypt(readSavedDatabase(), DATABASE_CONTEXT)) as DatabaseSettings, from: "settings", version };
  } catch {
    throw new DatabaseProblem("The saved connection can't be opened with this server's encryption key. Put the old key back, or disconnect and connect again.");
  }
}

/** Private addresses are fine when the environment names the host, or the install says it is on a private network. */
export const privateAllowed = (from: "environment" | "settings") => from === "environment" || openOnPurpose();

interface OpenDatabase {
  version: string;
  ready: Promise<{ sql: Sql; schema: RestSchema }>;
}

// One pool per server process, shared by every route bundle (Next.js may load this module more than once).
const GLOBAL_KEY = Symbol.for("miradhana.postgresDb");
const holder = globalThis as typeof globalThis & { [GLOBAL_KEY]?: OpenDatabase };

/** Runs handleRest's queries, hiding connection errors' own words. */
const runner = (sql: Sql): SqlRunner => ({
  query: async (text, params = []) => {
    try {
      return { rows: [...(await sql.unsafe(text, params as never[]))] as Record<string, unknown>[] };
    } catch (error) {
      // A five-character code from classes 22, 23, 42 and P0 is about the query itself; the rest is about the connection.
      if (/^(22|23|42|P0)[0-9A-Z]{3}$/.test(String((error as { code?: string }).code ?? ""))) throw error;
      throw new DatabaseProblem(connectionProblem(error));
    }
  },
});

async function open(settings: DatabaseSettings, from: "environment" | "settings") {
  const sql = await openDatabase(settings, { allowPrivate: privateAllowed(from), connections: 5, queryTimeout: 10 });
  try {
    return { sql, schema: await readSchema(runner(sql)) };
  } catch (error) {
    await sql.end({ timeout: 1 }).catch(() => undefined);
    throw error;
  }
}

/** The pool for the connection in use now. A change in Settings closes the old one. */
function connected() {
  const current = currentDatabase();
  if (!current) throw new DatabaseProblem("No database is connected.");
  const existing = holder[GLOBAL_KEY];
  if (existing?.version === current.version) return existing.ready;
  forgetDatabase();
  const opened: OpenDatabase = { version: current.version, ready: open(current.settings, current.from) };
  holder[GLOBAL_KEY] = opened;
  // A failed start isn't kept, so the next request tries again.
  opened.ready.catch(() => {
    if (holder[GLOBAL_KEY] === opened) delete holder[GLOBAL_KEY];
  });
  return opened.ready;
}

/** Closes the pool, letting queries that are running finish. */
export function forgetDatabase() {
  const existing = holder[GLOBAL_KEY];
  delete holder[GLOBAL_KEY];
  existing?.ready.then(({ sql }) => sql.end({ timeout: 10 })).catch(() => undefined);
}

/** A `fetch` for supabase-js that answers PostgREST requests from your own Postgres. */
export async function postgresFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    const { sql, schema } = await connected();
    return await handleRest(runner(sql), schema, new Request(input, init));
  } catch (error) {
    const message = error instanceof DatabaseProblem ? error.message : connectionProblem(error);
    return new Response(JSON.stringify({ message, code: "unreachable" }), { status: 503, headers: { "content-type": "application/json" } });
  }
}
