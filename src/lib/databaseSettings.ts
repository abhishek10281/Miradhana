import "server-only";
import { encrypt, encryptionConfigured } from "@/lib/crypto";
import { accessMode, environmentDatabase, openOnPurpose, storageMode, supabaseUrl, type StorageMode } from "@/lib/config";
import { hostKeepsFiles, removeSavedDatabase, writeSavedDatabase } from "@/lib/databaseFile";
import { DatabaseProblem, connectionProblem, summarizeDatabase, type DatabaseSettings, type DatabaseSummary } from "@/lib/databaseUrl";
import { readMigrations } from "@/lib/migrationFiles";
import { MigrationFailed } from "@/lib/migrationRunner";
import { currentDatabase, forgetDatabase, openOwnDatabase, type DatabaseOrigin, type OwnDatabase } from "@/lib/ownDatabase";
import { DATABASE_CONTEXT } from "@/lib/secretColumns";

/** Why the database can't be changed in Settings on this install. */
export type DatabaseLock = "environment" | "open" | "no-key" | "no-disk";

/** What a connection test found. */
export interface DatabaseReport {
  /** the product and its version, e.g. "Postgres 16.4" */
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
  from: DatabaseOrigin | null;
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
async function withDatabase<Result>(settings: DatabaseSettings, from: DatabaseOrigin, queryTimeout: number, work: (database: OwnDatabase) => Promise<Result>): Promise<Result> {
  const database = await openOwnDatabase(settings, from, { connections: 1, queryTimeout });
  try {
    return await work(database);
  } catch (error) {
    throw asProblem(error);
  } finally {
    await database.close().catch(() => undefined);
  }
}

/** Signs in to a database and looks at what is there. Changes nothing. */
export const testDatabase = (settings: DatabaseSettings, from: DatabaseOrigin = "settings"): Promise<DatabaseReport> =>
  withDatabase(settings, from, 10, async (database) => {
    const started = Date.now();
    const version = await database.version();
    const milliseconds = Date.now() - started;
    const { pending, strangers } = await database.status(readMigrations(settings.kind));
    return { version, milliseconds, pending: pending.map((file) => file.name), strangers };
  });

/** Creates or updates Miradhana's tables. */
const createTables = (settings: DatabaseSettings, from: DatabaseOrigin): Promise<void> =>
  withDatabase(settings, from, 60, async (database) => {
    try {
      await database.createTables(readMigrations(settings.kind));
    } catch (error) {
      if (!(error instanceof MigrationFailed)) throw error;
      const refused = /^42501$|ACCESS_DENIED/.test(String((error.cause as { code?: string } | null)?.code ?? ""));
      throw new DatabaseProblem(`${error.file} couldn't be applied, so nothing after it ran. ${refused ? "That user isn't allowed to create tables." : "Run npm run db:migrate to see why."}`);
    }
  });

/** Checks a database and gets it ready to be saved: it must answer, hold no one else's tables, and have Miradhana's (made here with `makeTables`). Returns the refusal to send, or null when it is ready. */
export async function connectDatabase(settings: DatabaseSettings, makeTables: boolean, from: DatabaseOrigin): Promise<{ status: number; body: { error: string; needsTables?: boolean; report?: DatabaseReport } } | null> {
  try {
    const report = await testDatabase(settings, from);
    if (report.strangers.length) return { status: 409, body: { error: "That database already has tables with Miradhana's names that Miradhana didn't make. Use an empty database.", report } };
    if (!report.pending.length) return null;
    if (!makeTables) return { status: 409, body: { error: "Miradhana's tables aren't all there yet.", needsTables: true, report } };
    await createTables(settings, from);
    return null;
  } catch (error) {
    return { status: 422, body: { error: error instanceof DatabaseProblem ? error.message : "Couldn't connect to the database." } };
  }
}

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
    return { ...view, from: "environment", connection: { kind: "postgres", host, port: 443, database: "postgres", user: "service role", encrypted: supabaseUrl()!.startsWith("https:") } };
  }
  if (view.storage !== "own") return view;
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
