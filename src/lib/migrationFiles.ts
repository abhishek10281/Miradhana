/**
 * Reads `supabase/migrations/*.sql` from disk. Used by `npm run db:migrate`
 * and by server routes (the files are bundled with them through
 * `outputFileTracingIncludes` in next.config.ts). Not `server-only` because the
 * migrate script runs outside Next.js, but it uses the file system, so never
 * import it from a client component.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { migrationOrder, type MigrationFile } from "./migrations";

/** Folder holding the numbered migration files, relative to the project root. */
const MIGRATIONS_DIR = join("supabase", "migrations");

/** Every migration file in run order, with its SQL. Empty when the folder can't be read. */
export function readMigrations(root: string = process.cwd()): MigrationFile[] {
  const folder = join(root, MIGRATIONS_DIR);
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  return migrationOrder(names).map((name) => ({ name, sql: readFileSync(join(folder, name), "utf8") }));
}
