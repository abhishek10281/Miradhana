/**
 * Opens a SQLite file, and the words SQLite uses where databases differ. Used
 * by Settings → Database (src/lib/ownDatabase.ts) and `npm run db:migrate`.
 * Files live in one folder on the server, MIRADHANA_SQLITE_DIR; a connection
 * names a file in it, never a path.
 */
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { DatabaseProblem } from "./databaseUrl";
import type { ColumnKind, TableDatabase, TableDialect, TableRunner } from "./tableRest";

/** An open SQLite file. */
export interface OpenSqlite extends TableDatabase {
  /** the product and its version, e.g. "SQLite 3.51.0" */
  version: () => Promise<string>;
  /** makes the file when it isn't there yet; until then the database looks empty */
  create: () => Promise<void>;
  close: () => Promise<void>;
}

const folder = () => process.env.MIRADHANA_SQLITE_DIR?.trim() || join(process.cwd(), ".miradhana-sqlite");

/** How long to wait for another program that is writing to the file. */
const BUSY_MILLISECONDS = 5_000;

/** Opens a file by name. Nothing is written, not even an empty file, until `create`. */
export function openSqlite(name: string): OpenSqlite {
  const path = join(folder(), name);
  let database: DatabaseSync | null = null;
  let onDisk = false;
  const open = async (make = false): Promise<DatabaseSync> => {
    if (database && (onDisk || !(make || existsSync(path)))) return database;
    const { DatabaseSync: Sqlite } = await import("node:sqlite").catch(() => {
      throw new DatabaseProblem("SQLite needs Node.js 22.13 or newer on the server.");
    });
    database?.close();
    database = null;
    onDisk = make || existsSync(path);
    if (make) mkdirSync(folder(), { recursive: true, mode: 0o700 });
    database = new Sqlite(onDisk ? path : ":memory:", { enableForeignKeyConstraints: true });
    database.exec(`pragma busy_timeout = ${BUSY_MILLISECONDS}`);
    if (make) chmodSync(path, 0o600);
    return database;
  };
  const runner: TableRunner = {
    query: async (sql, values = []) => (await open()).prepare(sql).all(...(values as SQLInputValue[])) as Record<string, unknown>[],
  };

  // One connection, so everything takes turns: a query must never land inside someone else's transaction.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = last.then(work);
    last = result.catch(() => undefined);
    return result;
  };
  return {
    query: (sql, values) => inTurn(() => runner.query(sql, values)),
    transaction: (work) =>
      inTurn(async () => {
        const connection = await open();
        connection.exec("begin immediate");
        try {
          const result = await work(runner);
          connection.exec("commit");
          return result;
        } catch (error) {
          try {
            connection.exec("rollback");
          } catch {
            // SQLite already undid it by itself, as it does when the disk is full.
          }
          throw error;
        }
      }),
    version: async () => `SQLite ${(await inTurn(() => runner.query("select sqlite_version() as version")))[0].version}`,
    create: () => inTurn(async () => void (await open(true))),
    close: () => inTurn(async () => database?.close()),
  };
}

/** What each type in database/sqlite/ holds. */
const KINDS: Record<string, ColumnKind> = { json_text: "json", time_text: "time", date_text: "date", boolean: "boolean", numeric: "number", int: "number", integer: "number" };

/** A value as the file keeps it. SQLite takes anything in any column, so what isn't a number or a date is refused here. */
function toDatabase(kind: ColumnKind, value: unknown): string | number | null {
  if (value === undefined || value === null) return null;
  switch (kind) {
    case "json":
      return JSON.stringify(value);
    case "boolean":
      return value === true || value === "true" || value === 1 ? 1 : 0;
    case "number": {
      const number = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
      if (!Number.isFinite(number)) throw new Error("invalid input syntax for type numeric");
      return number;
    }
    case "time":
      return new Date(value as string).toISOString();
    case "date":
      return new Date(`${String(value).slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10);
    default:
      return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
}

/** A value from the file as PostgREST would answer it. */
function fromDatabase(kind: ColumnKind, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (kind === "json") return JSON.parse(String(value));
  return kind === "boolean" ? Boolean(value) : value;
}

/** SQLite's result codes: a mistake in the statement, a broken constraint, a value of the wrong type. */
const ABOUT_THE_QUERY = new Set([1, 19, 20]);

/** How SQLite says things. */
export const sqliteDialect: TableDialect = {
  readSchema: async (database) => {
    const columns = await database.query('select tables.name as "table", columns.name as "column", lower(columns.type) as type, columns."notnull" as required from sqlite_schema as tables, pragma_table_info(tables.name) as columns where tables.type = \'table\'');
    return new Map(columns.map((column) => [`${column.table}.${column.column}`, { kind: KINDS[String(column.type)] ?? "text", nullable: !column.required }]));
  },
  tableNames: async (database) => (await database.query("select name from sqlite_schema where type = 'table'")).map((row) => String(row.name)),
  quote: (name) => `"${name}"`,
  replace: (keys, columns) => ` on conflict (${keys.join(", ")}) do update set ${columns.map((column) => `${column} = excluded.${column}`).join(", ")}`,
  lock: "",
  maxValues: 30_000,
  toDatabase,
  fromDatabase,
  queryError: (error) => {
    const { errcode = 0, message = "" } = error as { errcode?: number; message?: string };
    if (!ABOUT_THE_QUERY.has(errcode & 255)) return null;
    const missing = message.match(/no such table: (\w+)/)?.[1];
    if (missing) return { message: `relation "${missing}" does not exist`, code: "42P01" };
    if (/no such column|has no column/.test(message)) return { message: "column does not exist", code: "42703" };
    if (/UNIQUE constraint/.test(message)) return { message: "duplicate key value violates unique constraint", code: "23505" };
    return { message, code: "sqlite" };
  },
};
