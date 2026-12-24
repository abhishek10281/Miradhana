/**
 * Opens MySQL or MariaDB, and the words they use where databases differ. Used
 * by Settings → Database (src/lib/ownDatabase.ts) and `npm run db:migrate`.
 */
import { connect } from "node:net";
import mysql, { type Pool, type PoolConnection } from "mysql2/promise";
import type { DatabaseSettings } from "./databaseUrl";
import type { ColumnKind, TableDatabase, TableDialect, TableRunner } from "./tableRest";

/** An open MySQL or MariaDB. */
export interface OpenMysql extends TableDatabase {
  /** the product and its version, e.g. "MariaDB 10.11.14" */
  version: () => Promise<string>;
  close: () => Promise<void>;
}

/** Strict values, so what doesn't fit is refused instead of cut short, and times in UTC. */
const SESSION = "set session sql_mode = 'STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION,ERROR_FOR_DIVISION_BY_ZERO,NO_ZERO_DATE,NO_ZERO_IN_DATE', time_zone = '+00:00'";

const ATTEMPTS = 3;

/**
 * Opens a pool. `addresses` are the host's, already checked: the connection
 * goes to those and nowhere else, while the certificate must be valid for the
 * name in `settings.host`.
 */
export function openMysql(settings: DatabaseSettings, addresses: string[], options: { connections: number; queryTimeout: number }): OpenMysql {
  let next = 0;
  const pool: Pool = mysql.createPool({
    host: settings.host,
    port: settings.port,
    database: settings.database,
    user: settings.user,
    password: settings.password,
    stream: () => connect(settings.port, addresses[next++ % addresses.length]),
    ssl: settings.encrypted ? { rejectUnauthorized: true, verifyIdentity: true, minVersion: "TLSv1.2", ca: settings.certificate } : undefined,
    connectionLimit: options.connections,
    maxPreparedStatements: 100,
    connectTimeout: 8_000,
    idleTimeout: 30_000,
    charset: "utf8mb4_bin",
    timezone: "Z",
    dateStrings: ["DATE"],
    decimalNumbers: true,
    jsonStrings: true,
  });
  pool.pool.on("connection", (connection) => {
    // Queued before anything else runs on this connection.
    connection.query(SESSION, (error) => {
      if (error) connection.destroy();
    });
  });
  const runnerFor = (target: Pool | PoolConnection): TableRunner => ({
    query: async (sql, values = []) => {
      const [rows] = await target.execute({ sql, timeout: options.queryTimeout * 1000 }, values as string[]);
      return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
    },
  });
  const once = async <Result>(work: (runner: TableRunner) => Promise<Result>): Promise<Result> => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(runnerFor(connection));
      await connection.commit();
      connection.release();
      return result;
    } catch (error) {
      // A connection that can't even roll back is thrown away, and the server then undoes its work.
      await connection.rollback().then(
        () => connection.release(),
        () => connection.destroy(),
      );
      throw error;
    }
  };
  return {
    ...runnerFor(pool),
    transaction: async (work) => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await once(work);
        } catch (error) {
          // Two saves at the same moment: the server undoes one completely and asks for another try.
          if ((error as { code?: string }).code !== "ER_LOCK_DEADLOCK" || attempt === ATTEMPTS) throw error;
        }
      }
    },
    version: async () => {
      const [rows] = await pool.query("select version() as version");
      const text = String((rows as { version: string }[])[0].version);
      return `${/mariadb/i.test(text) ? "MariaDB" : "MySQL"} ${text.split("-")[0]}`;
    },
    close: () => pool.end(),
  };
}

/** Reads the columns of the connected database. */
const readSchema: TableDialect["readSchema"] = async (database) => {
  const columns = await database.query(
    "select table_name as table_name, column_name as column_name, data_type as data_type, column_type as column_type, is_nullable as is_nullable, column_comment as column_comment from information_schema.columns where table_schema = database()",
  );
  const kindOf = (column: Record<string, unknown>): ColumnKind => {
    if (column.column_comment === "json") return "json";
    if (column.column_type === "tinyint(1)") return "boolean";
    const type = String(column.data_type);
    return type === "datetime" ? "time" : type === "date" ? "date" : ["decimal", "int", "bigint"].includes(type) ? "number" : "text";
  };
  return new Map(columns.map((column) => [`${column.table_name}.${column.column_name}`, { kind: kindOf(column), nullable: column.is_nullable === "YES" }]));
};

/** A value as the database takes it. Times are kept in UTC; numbers go as text, so none is rounded on the way. */
function toDatabase(kind: ColumnKind, value: unknown): string | number | null {
  if (value === undefined || value === null) return null;
  switch (kind) {
    case "json":
      return JSON.stringify(value);
    case "boolean":
      return value === true || value === "true" || value === 1 ? 1 : 0;
    case "time":
      return new Date(value as string).toISOString().replace("T", " ").replace("Z", "");
    case "date":
      return String(value).slice(0, 10);
    default:
      return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
}

/** A value from the database as PostgREST would answer it. */
function fromDatabase(kind: ColumnKind, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (kind === "json") return typeof value === "string" ? JSON.parse(value) : value;
  if (kind === "boolean") return Boolean(value);
  if (kind === "number") return Number(value);
  return value;
}

/** Whether the server refused the query itself, rather than the connection failing. */
function aboutTheQuery(error: unknown): boolean {
  const { code, sqlState, fatal } = error as { code?: string; sqlState?: string; fatal?: boolean };
  return Boolean(sqlState) && !fatal && !/ACCESS_DENIED|LOCK_DEADLOCK|LOCK_WAIT_TIMEOUT/.test(code ?? "");
}

/** How MySQL and MariaDB say things. */
export const mysqlDialect: TableDialect = {
  readSchema,
  tableNames: async (database) => (await database.query("select table_name as name from information_schema.tables where table_schema = database()")).map((row) => String(row.name)),
  quote: (name) => `\`${name}\``,
  replace: (_keys, columns) => ` on duplicate key update ${columns.map((column) => `${column} = values(${column})`).join(", ")}`,
  lock: " for update",
  maxValues: 60_000,
  toDatabase,
  fromDatabase,
  queryError: (error) => {
    if (!aboutTheQuery(error)) return null;
    const { code, message } = error as { code: string; message?: string };
    if (code === "ER_NO_SUCH_TABLE") return { message: `relation "${message?.match(/\.(\w+)'/)?.[1] ?? "table"}" does not exist`, code: "42P01" };
    if (code === "ER_BAD_FIELD_ERROR") return { message: "column does not exist", code: "42703" };
    if (code === "ER_DUP_ENTRY") return { message: "duplicate key value violates unique constraint", code: "23505" };
    return { message: String(message ?? error), code };
  },
};
