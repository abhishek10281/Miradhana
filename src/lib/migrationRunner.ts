/**
 * Applies the migrations to a Postgres and says which are left. Shared by
 * `npm run db:migrate` (scripts/db-migrate.ts) and Settings → Database, so
 * both leave the same record in `schema_migrations`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "postgres";
import { checksumOf, needsSupabaseRoles, pendingMigrations, tablesCreatedBy, type MigrationFile } from "./migrations";

const LEDGER_SQL = `create table if not exists schema_migrations (
  filename text primary key,
  checksum text,
  applied_at timestamptz not null default now()
);
alter table schema_migrations enable row level security;`;

/** Any one number works: it only has to be the same everywhere migrations run. */
const LOCK_KEY = 7_102_026;

/** One recorded migration. */
export interface AppliedMigration {
  filename: string;
  checksum: string | null;
}

/** A migration that failed; it was rolled back and nothing after it ran. */
export class MigrationFailed extends Error {
  constructor(
    readonly file: string,
    override readonly cause: unknown,
  ) {
    super(`${file} failed: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

/** Runs `work` while holding the lock that keeps two migration runs apart. Needs a client with one connection (`max: 1`). */
export async function withMigrationLock<Result>(sql: Sql, work: () => Promise<Result>): Promise<Result> {
  await sql`select pg_advisory_lock(${LOCK_KEY})`;
  try {
    return await work();
  } finally {
    await sql`select pg_advisory_unlock(${LOCK_KEY})`.catch(() => undefined);
  }
}

/** What `schema_migrations` records; empty when the table isn't there. */
export async function appliedMigrations(sql: Sql): Promise<AppliedMigration[]> {
  const [ledger] = await sql`select to_regclass('public.schema_migrations') as name`;
  return ledger?.name ? sql<AppliedMigration[]>`select filename, checksum from public.schema_migrations` : [];
}

/** Creates what every migration run relies on: Supabase's role names (on plain Postgres) and the ledger. Returns whether the roles had to be made. */
export async function prepareMigrations(sql: Sql): Promise<boolean> {
  const roles = (await sql<{ rolname: string }[]>`select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')`).map((row) => row.rolname);
  const plainPostgres = needsSupabaseRoles(roles);
  if (plainPostgres) await sql.unsafe(readFileSync(join(process.cwd(), "supabase", "plain-postgres-roles.sql"), "utf8"));
  await sql.unsafe(LEDGER_SQL);
  return plainPostgres;
}

/** Applies one migration and records it, in one transaction. */
export async function applyMigration(sql: Sql, file: MigrationFile) {
  try {
    await sql.begin(async (transaction) => {
      await transaction.unsafe(file.sql);
      await transaction`insert into schema_migrations (filename, checksum) values (${file.name}, ${checksumOf(file.sql)})`;
    });
  } catch (error) {
    throw new MigrationFailed(file.name, error);
  }
}

/** Where a database stands: the migrations it still needs, and tables of the same names that Miradhana has no record of making. */
export async function migrationStatus(sql: Sql, files: MigrationFile[]): Promise<{ pending: MigrationFile[]; strangers: string[] }> {
  const applied = await appliedMigrations(sql);
  const pending = pendingMigrations(files, applied.map((row) => row.filename));
  if (applied.length) return { pending, strangers: [] };
  const ours = files.flatMap((file) => tablesCreatedBy(file.sql).map((created) => created.table)).filter((table) => table !== "schema_migrations");
  const existing = await sql<{ name: string }[]>`select table_name as name from information_schema.tables where table_schema = 'public'`;
  return { pending, strangers: existing.map((row) => row.name).filter((name) => ours.includes(name)) };
}

/** Applies every migration that is left, in order. Returns how many ran. */
export async function applyPending(sql: Sql, files: MigrationFile[]): Promise<number> {
  return withMigrationLock(sql, async () => {
    await prepareMigrations(sql);
    const pending = pendingMigrations(files, (await appliedMigrations(sql)).map((row) => row.filename));
    for (const file of pending) await applyMigration(sql, file);
    return pending.length;
  });
}
