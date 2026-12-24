import "server-only";
import { encrypt, encryptionConfigured } from "@/lib/crypto";
import { accessMode, environmentDatabase, openOnPurpose, storageMode, supabaseUrl, type StorageMode } from "@/lib/config";
import { hostKeepsFiles, removeSavedDatabase, writeSavedDatabase } from "@/lib/databaseFile";
import { connectionProblem, summarizeDatabase, type DatabaseSettings, type DatabaseSummary } from "@/lib/databaseUrl";
import { readMigrations } from "@/lib/migrationFiles";
import { MigrationFailed, applyPending, migrationStatus } from "@/lib/migrationRunner";
import { DatabaseProblem, currentDatabase, forgetDatabase, openDatabase, privateAllowed } from "@/lib/postgresDb";
import { DATABASE_CONTEXT } from "@/lib/secretColumns";

/** Why the database can't be changed in Settings on this install. */
export type DatabaseLock = "environment" | "open" | "no-key" | "no-disk";

/** What a connection test found. */
export interface DatabaseReport {
  /** Postgres's version number, e.g. 16.4 */
  version: string;
  milliseconds: number;
  /** migrations this database still needs */
  pending: string[];
  /** tables with Miradhana's names that it has no record of making */
  strangers: string[];
}

/** Settings → Database in one answer. Nothing here is secret: the password never leaves the server. */
export interface DatabaseView {
  storage: StorageMode;
  from: "environment" | "settings" | null;
  connection: DatabaseSummary | null;
  lock: DatabaseLock | null;
  problem: string | null;
  report: DatabaseReport | null;
}

/** Whether Settings may change the database here, and if not, why. */
export function databaseLock(): DatabaseLock | null {
  if (environmentDatabase()) return "environment";
  // Anyone who reaches an open install is its owner, so it must say on purpose that it is private.
  if (accessMode() !== "google" && !openOnPurpose()) return "open";
  if (!encryptionConfigured()) return "no-key";
  return hostKeepsFiles() ? null : "no-disk";
}

const asProblem = (error: unknown) => (error instanceof DatabaseProblem ? error : new DatabaseProblem(connectionProblem(error)));

/** Opens a connection for one job and always closes it. Any failure comes out as a sentence that is safe to show. */
async function withDatabase<Result>(settings: DatabaseSettings, from: "environment" | "settings", queryTimeout: number, work: (sql: Awaited<ReturnType<typeof openDatabase>>) => Promise<Result>): Promise<Result> {
  const sql = await openDatabase(settings, { allowPrivate: privateAllowed(from), connections: 1, queryTimeout });
  try {
    return await work(sql);
  } catch (error) {
    throw asProblem(error);
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

/** Signs in to a database and looks at what is there. Changes nothing. */
export const testDatabase = (settings: DatabaseSettings, from: "environment" | "settings" = "settings"): Promise<DatabaseReport> =>
  withDatabase(settings, from, 10, async (sql) => {
    const started = Date.now();
    const [server] = await sql`select current_setting('server_version') as version`;
    const milliseconds = Date.now() - started;
    const { pending, strangers } = await migrationStatus(sql, readMigrations());
    return { version: String(server.version).split(" ")[0], milliseconds, pending: pending.map((file) => file.name), strangers };
  });

/** Creates or updates Miradhana's tables. */
export const createTables = (settings: DatabaseSettings): Promise<number> =>
  withDatabase(settings, "settings", 60, async (sql) => {
    try {
      return await applyPending(sql, readMigrations());
    } catch (error) {
      if (error instanceof MigrationFailed) throw new DatabaseProblem(`${error.file} couldn't be applied, so nothing after it ran. ${(error.cause as { code?: string } | null)?.code === "42501" ? "That user isn't allowed to create tables." : "Run npm run db:migrate to see why."}`);
      throw error;
    }
  });

/** Encrypts the connection, saves it and switches to it. The next request uses the new database. */
export function saveDatabase(settings: DatabaseSettings) {
  writeSavedDatabase(encrypt(JSON.stringify(settings), DATABASE_CONTEXT));
  forgetDatabase();
}

/** Forgets the saved connection and goes back to the built-in database. The database itself isn't touched. */
export function stopUsingDatabase() {
  removeSavedDatabase();
  forgetDatabase();
}

/** Everything Settings → Database shows, with a live check of the connection in use. */
export async function databaseView(): Promise<DatabaseView> {
  const view: DatabaseView = { storage: storageMode(), from: null, connection: null, lock: databaseLock(), problem: null, report: null };
  if (view.storage === "supabase") {
    let host = "";
    try {
      host = new URL(supabaseUrl()!).hostname;
    } catch {
      view.problem = "SUPABASE_URL isn't an address.";
    }
    return { ...view, from: "environment", connection: { host, port: 443, database: "postgres", user: "service role", encrypted: supabaseUrl()!.startsWith("https:") } };
  }
  if (view.storage !== "postgres") return view;
  view.from = environmentDatabase() ? "environment" : "settings";
  try {
    const current = currentDatabase();
    if (!current) return view;
    view.connection = summarizeDatabase(current.settings);
    view.report = await testDatabase(current.settings, current.from);
  } catch (error) {
    view.problem = asProblem(error).message;
  }
  return view;
}
