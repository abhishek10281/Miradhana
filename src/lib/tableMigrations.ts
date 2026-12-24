/**
 * Applies Miradhana's tables (database/<kind>/*.sql) to a database other than
 * Postgres. Used by Settings → Database and `npm run db:migrate`.
 */
import { MigrationFailed } from "./migrationRunner";
import { checksumOf, pendingMigrations, tablesCreatedBy, type MigrationFile } from "./migrations";
import type { TableDialect, TableRunner } from "./tableRest";

const LEDGER = "schema_migrations";

/** The statements of a file: each ends with a semicolon at the end of a line. */
const statementsOf = (sql: string) =>
  sql
    .replace(/^--.*$/gm, "")
    .split(/;\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);

/** The files still to apply, and tables with Miradhana's names that it has no record of making. */
export async function tableStatus(database: TableRunner, dialect: TableDialect, files: MigrationFile[]): Promise<{ pending: MigrationFile[]; strangers: string[] }> {
  const existing = await dialect.tableNames(database);
  // The ledger is always made first, so tables beside one, even an empty one, are ours from a setup that stopped half way.
  if (existing.includes(LEDGER)) return { pending: pendingMigrations(files, (await database.query(`select filename from ${LEDGER}`)).map((row) => String(row.filename))), strangers: [] };
  const ours = files.flatMap((file) => tablesCreatedBy(file.sql).map((created) => created.table));
  return { pending: files, strangers: existing.filter((name) => ours.includes(name)) };
}

/**
 * Applies every file that is left. MySQL can't undo table changes, so there a
 * file that fails may be half applied; its statements are safe to run again, and it
 * is recorded only when all of them worked.
 */
export async function applyTableFiles(database: TableRunner, dialect: TableDialect, files: MigrationFile[]): Promise<string[]> {
  const { pending } = await tableStatus(database, dialect, files);
  for (const file of pending) {
    try {
      for (const statement of statementsOf(file.sql)) await database.query(statement);
      await database.query(`insert into ${LEDGER} (filename, checksum) values (?, ?)${dialect.replace(["filename"], ["checksum"])}`, [file.name, checksumOf(file.sql)]);
    } catch (error) {
      throw new MigrationFailed(file.name, error);
    }
  }
  return pending.map((file) => file.name);
}
