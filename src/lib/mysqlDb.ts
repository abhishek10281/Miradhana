/**
 * Opens MySQL or MariaDB and applies Miradhana's tables to it. Used by
 * Settings → Database (src/lib/ownDatabase.ts) and `npm run db:migrate`.
 */
import { connect } from "node:net";
import mysql, { type Pool, type PoolConnection } from "mysql2/promise";
import type { DatabaseSettings } from "./databaseUrl";
import { MigrationFailed } from "./migrationRunner";
import { checksumOf, pendingMigrations, tablesCreatedBy, type MigrationFile } from "./migrations";
import type { MysqlDatabase, MysqlRunner } from "./mysqlRest";

/** An open MySQL or MariaDB. */
export interface OpenMysql extends MysqlDatabase {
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
  const runnerFor = (target: Pool | PoolConnection): MysqlRunner => ({
    query: async (sql, values = []) => {
      const [rows] = await target.execute({ sql, timeout: options.queryTimeout * 1000 }, values as string[]);
      return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
    },
  });
  const once = async <Result>(work: (runner: MysqlRunner) => Promise<Result>): Promise<Result> => {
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

const LEDGER = "schema_migrations";

/** The statements of a file: each ends with a semicolon at the end of a line. */
const statementsOf = (sql: string) =>
  sql
    .replace(/^--.*$/gm, "")
    .split(/;\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);

const tableNames = async (database: MysqlRunner) => (await database.query("select table_name as name from information_schema.tables where table_schema = database()")).map((row) => String(row.name));

/** The files still to apply, and tables with Miradhana's names that it has no record of making. */
export async function mysqlMigrationStatus(database: MysqlRunner, files: MigrationFile[]): Promise<{ pending: MigrationFile[]; strangers: string[] }> {
  const existing = await tableNames(database);
  // The ledger is always made first, so tables beside one, even an empty one, are ours from a setup that stopped half way.
  if (existing.includes(LEDGER)) return { pending: pendingMigrations(files, (await database.query(`select filename from ${LEDGER}`)).map((row) => String(row.filename))), strangers: [] };
  const ours = files.flatMap((file) => tablesCreatedBy(file.sql).map((created) => created.table));
  return { pending: files, strangers: existing.filter((name) => ours.includes(name)) };
}

/**
 * Applies every file that is left. MySQL can't undo table changes, so a file
 * that fails may be half applied; its statements are safe to run again, and it
 * is recorded only when all of them worked.
 */
export async function applyMysqlMigrations(database: MysqlRunner, files: MigrationFile[]): Promise<string[]> {
  const { pending } = await mysqlMigrationStatus(database, files);
  for (const file of pending) {
    try {
      for (const statement of statementsOf(file.sql)) await database.query(statement);
      await database.query(`insert into ${LEDGER} (filename, checksum) values (?, ?) on duplicate key update checksum = values(checksum)`, [file.name, checksumOf(file.sql)]);
    } catch (error) {
      throw new MigrationFailed(file.name, error);
    }
  }
  return pending.map((file) => file.name);
}
