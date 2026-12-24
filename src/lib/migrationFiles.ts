/**
 * Reads `supabase/migrations/*.sql` (and `database/<kind>/*.sql`) from disk. Used by `npm run db:migrate`
 * and by server routes (the files are bundled with them through
 * `outputFileTracingIncludes` in next.config.ts). Not `server-only` because the
 * migrate script runs outside Next.js, but it uses the file system, so never
 * import it from a client component.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseKind } from "./databaseUrl";
import { migrationOrder, type MigrationFile } from "./migrations";

/** Folders holding the numbered migration files for each kind of database, relative to the project root. */
const FOLDERS: Record<DatabaseKind, string> = { postgres: join("supabase", "migrations"), mysql: join("database", "mysql"), sqlite: join("database", "sqlite") };

/** Every migration file for a kind of database in run order, with its SQL. Empty when the folder can't be read. */
export function readMigrations(kind: DatabaseKind = "postgres"): MigrationFile[] {
  const folder = join(process.cwd(), FOLDERS[kind]);
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  return migrationOrder(names).map((name) => ({ name, sql: readFileSync(join(folder, name), "utf8") }));
}
