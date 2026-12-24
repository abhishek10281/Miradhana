import "server-only";
import { lookup } from "node:dns/promises";
import { decrypt } from "@/lib/crypto";
import { environmentDatabase, openOnPurpose } from "@/lib/config";
import { readSavedDatabase, savedDatabaseVersion, serverless } from "@/lib/databaseFile";
import { DatabaseProblem, UNREACHABLE, connectionProblem, destinationProblem, parseDatabaseUrl, type DatabaseSettings } from "@/lib/databaseUrl";
import type { MigrationFile } from "@/lib/migrations";
import { DATABASE_CONTEXT } from "@/lib/secretColumns";
import { applyTableFiles, tableStatus } from "@/lib/tableMigrations";
import { handleTableRest, type TableDatabase, type TableDialect, type TableSchema } from "@/lib/tableRest";

/**
 * Your own database, reached by connection string: MIRADHANA_DATABASE_URL, or
 * the one saved in Settings → Database. supabase-js talks to it through
 * `ownFetch`, so the rest of the app can't tell it from the others. Each kind
 * of database is opened by its own module, loaded only when it is used.
 */

/** One open database, whatever its kind. */
export interface OwnDatabase {
  /** answers a request from supabase-js */
  answer: (request: Request) => Promise<Response>;
  /** the product and its version, e.g. "Postgres 16.4" */
  version: () => Promise<string>;
  /** the migrations it still needs, and tables of the same names that Miradhana has no record of making */
  status: (files: MigrationFile[]) => Promise<{ pending: MigrationFile[]; strangers: string[] }>;
  /** creates or updates Miradhana's tables */
  createTables: (files: MigrationFile[]) => Promise<void>;
  /** closes it once the queries that are running finish */
  close: () => Promise<void>;
}

/** Where a connection came from: the server's environment, the owner's Settings, or an invited person's. */
export type DatabaseOrigin = "environment" | "settings" | "person";

/**
 * Opens a database. The host name is looked up once here and every address it
 * has is checked; the connection then goes to those addresses and no others,
 * so a name that later points somewhere else changes nothing. Private
 * addresses are fine when the environment names the host, or the install says
 * it is on a private network.
 */
export async function openOwnDatabase(settings: DatabaseSettings, from: DatabaseOrigin, options: { connections: number; queryTimeout: number }): Promise<OwnDatabase> {
  if (settings.kind === "sqlite") {
    if (from === "person") throw new DatabaseProblem("A SQLite file would be on Miradhana's server, not yours. Use a Postgres, MySQL or MariaDB database.");
    if (serverless()) throw new DatabaseProblem("This host doesn't keep files, so a SQLite file would be lost. Use a database server instead.");
    const { openSqlite, sqliteDialect } = await import("@/lib/sqliteDb");
    const file = openSqlite(settings.database);
    return throughTables(file, sqliteDialect, file.create);
  }
  let addresses: string[];
  try {
    addresses = (await lookup(settings.host, { all: true })).map((found) => found.address);
  } catch (error) {
    throw new DatabaseProblem(connectionProblem(error));
  }
  const problem = destinationProblem(addresses, { allowPrivate: from === "environment" || openOnPurpose(), encrypted: settings.encrypted, personal: from === "person" });
  if (problem) throw new DatabaseProblem(problem);
  if (settings.kind === "postgres") return (await import("@/lib/postgresDb")).openPostgres(settings, addresses, options);
  const { mysqlDialect, openMysql } = await import("@/lib/mysqlDb");
  return throughTables(openMysql(settings, addresses, options), mysqlDialect);
}

/** An OwnDatabase out of any database that has a dialect (src/lib/tableRest.ts). */
function throughTables(database: TableDatabase & Pick<OwnDatabase, "version" | "close">, dialect: TableDialect, prepare?: () => Promise<void>): OwnDatabase {
  let schema: TableSchema | undefined;
  return {
    answer: async (request) => {
      // An empty database isn't remembered: its tables may be made while this server runs.
      if (!schema?.size) schema = await dialect.readSchema(database);
      return handleTableRest(database, schema, dialect, request);
    },
    version: database.version,
    status: (files) => tableStatus(database, dialect, files),
    createTables: async (files) => {
      await prepare?.();
      await applyTableFiles(database, dialect, files);
    },
    close: database.close,
  };
}

/** The connection this install uses, or null when it has none. Throws a DatabaseProblem when it can't be read. */
export function currentDatabase(): { settings: DatabaseSettings; from: DatabaseOrigin; version: string } | null {
  const named = environmentDatabase();
  if (named === "supabase") return null;
  if (named === "own") {
    const parsed = parseDatabaseUrl(process.env.MIRADHANA_DATABASE_URL!, process.env.MIRADHANA_DATABASE_CA?.replace(/\\n/g, "\n"));
    if ("problem" in parsed) throw new DatabaseProblem(`MIRADHANA_DATABASE_URL: ${parsed.problem}`);
    return { settings: parsed.settings, from: "environment", version: "environment" };
  }
  const version = savedDatabaseVersion();
  if (!version) return null;
  try {
    // Connections saved before other databases were supported don't name their kind.
    return { settings: { kind: "postgres", ...(JSON.parse(decrypt(readSavedDatabase(), DATABASE_CONTEXT)) as Omit<DatabaseSettings, "kind">) }, from: "settings", version };
  } catch {
    throw new DatabaseProblem("The saved connection can't be opened with this server's encryption key. Put the old key back, or disconnect and connect again.");
  }
}

interface Connected {
  version: string;
  database: Promise<OwnDatabase>;
}

// One connection pool per server process, shared by every route bundle (Next.js may load this module more than once).
const GLOBAL_KEY = Symbol.for("miradhana.ownDatabase");
const holder = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Connected };

/** The database in use now. A change in Settings closes the old one. */
function connected(): Promise<OwnDatabase> {
  const current = currentDatabase();
  if (!current) throw new DatabaseProblem("No database is connected.");
  const existing = holder[GLOBAL_KEY];
  if (existing?.version === current.version) return existing.database;
  forgetDatabase();
  const opened: Connected = { version: current.version, database: openOwnDatabase(current.settings, current.from, { connections: 5, queryTimeout: 10 }) };
  holder[GLOBAL_KEY] = opened;
  // A failed start isn't kept, so the next request tries again.
  opened.database.catch(() => {
    if (holder[GLOBAL_KEY] === opened) delete holder[GLOBAL_KEY];
  });
  return opened.database;
}

/** Closes the connections, letting queries that are running finish. */
export function forgetDatabase() {
  const existing = holder[GLOBAL_KEY];
  delete holder[GLOBAL_KEY];
  existing?.database.then((database) => database.close()).catch(() => undefined);
}

/** A `fetch` for supabase-js that answers its requests from your own database. */
export async function ownFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await (await connected()).answer(new Request(input, init));
  } catch (error) {
    const message = error instanceof DatabaseProblem ? error.message : connectionProblem(error);
    return new Response(JSON.stringify({ message, code: UNREACHABLE }), { status: 503, headers: { "content-type": "application/json" } });
  }
}
