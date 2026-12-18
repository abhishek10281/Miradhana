/**
 * npm run db:migrate: applies supabase/migrations/*.sql, in order, to the
 * Postgres in DATABASE_URL (Supabase or plain Postgres), recording each file in
 * a `schema_migrations` table and skipping the ones already recorded.
 *
 *   DATABASE_URL=postgresql://... npm run db:migrate
 *   npm run db:migrate -- --dry-run            show what would run
 *   npm run db:migrate -- --mark-applied       record every file as applied without running it
 *   npm run db:migrate -- --mark-applied=0004  same, for files up to 0004 (set up by hand in the SQL editor)
 *
 * Each file runs in its own transaction, so a failing file leaves nothing half
 * applied. On plain Postgres the Supabase role names the migrations mention
 * (anon, authenticated, service_role) are created first from
 * supabase/plain-postgres-roles.sql. The connection string is never printed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { readMigrations } from "../src/lib/migrationFiles";
import { changedSinceApplied, checksumOf, describeDatabaseUrl, filesToMark, needsSupabaseRoles, parseMigrateArgs, pendingMigrations } from "../src/lib/migrations";

const USAGE = `Usage: DATABASE_URL=postgresql://user:password@host:5432/postgres npm run db:migrate [-- options]

Options:
  --dry-run              list what would run, change nothing
  --mark-applied         record every migration as applied without running it
  --mark-applied=0004    record migrations up to 0004 as applied (for databases set up by hand)
  --help                 this text

Supabase: use the connection string from Project settings > Database (session
pooler or direct connection). Plain Postgres works too.`;

const LEDGER_SQL = `create table if not exists schema_migrations (
  filename text primary key,
  checksum text,
  applied_at timestamptz not null default now()
);
alter table schema_migrations enable row level security;`;

/** Any one number works: it only has to be the same for every db:migrate run. */
const LOCK_KEY = 7_102_026;

const fail = (message: string): never => {
  console.error(`db:migrate: ${message}`);
  process.exit(1);
};

async function main() {
  const options = parseMigrateArgs(process.argv.slice(2));
  if ("error" in options) return fail(`${options.error}\n\n${USAGE}`);
  if (options.help) return console.log(USAGE);

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return fail(`DATABASE_URL is not set.\n\n${USAGE}`);
  const files = readMigrations();
  if (!files.length) return fail("no files found in supabase/migrations/. Run this from the project root.");

  console.log(`Database: ${describeDatabaseUrl(databaseUrl)}`);
  // prepare: false works through Supabase's transaction pooler too; one connection keeps the lock and the work together.
  const sql = postgres(databaseUrl, { prepare: false, max: 1, connect_timeout: 15, onnotice: () => {} });
  try {
    await sql`select pg_advisory_lock(${LOCK_KEY})`;

    const roles = (await sql<{ rolname: string }[]>`select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')`).map((row) => row.rolname);
    if (needsSupabaseRoles(roles)) {
      console.log("Plain Postgres: creating the Supabase role names the migrations use (supabase/plain-postgres-roles.sql).");
      if (!options.dryRun) await sql.unsafe(readFileSync(join(process.cwd(), "supabase", "plain-postgres-roles.sql"), "utf8"));
    }

    if (!options.dryRun) await sql.unsafe(LEDGER_SQL);
    const ledgerExists = (await sql`select to_regclass('public.schema_migrations') as name`)[0]?.name !== null;
    const applied = ledgerExists ? await sql<{ filename: string; checksum: string | null }[]>`select filename, checksum from schema_migrations` : [];

    for (const changed of changedSinceApplied(files, applied)) {
      console.warn(`Warning: ${changed} changed after it was applied. Migrations are not re-run; put changes in a new file.`);
    }

    if (options.markApplied) {
      const toMark = filesToMark(files, options.markApplied).filter((file) => !applied.some((row) => row.filename === file.name));
      for (const file of toMark) {
        console.log(`${options.dryRun ? "Would mark" : "Marked"} as applied: ${file.name}`);
        if (!options.dryRun) await sql`insert into schema_migrations (filename, checksum) values (${file.name}, null) on conflict (filename) do nothing`;
      }
      if (!toMark.length) console.log("Nothing to mark: those migrations are already recorded.");
      return;
    }

    const pending = pendingMigrations(
      files,
      applied.map((row) => row.filename),
    );
    if (!pending.length) {
      console.log(`Up to date: all ${files.length} migrations are applied.`);
      return;
    }
    for (const file of pending) {
      if (options.dryRun) {
        console.log(`Would apply: ${file.name}`);
        continue;
      }
      process.stdout.write(`Applying ${file.name} ... `);
      try {
        await sql.begin(async (transaction) => {
          await transaction.unsafe(file.sql);
          await transaction`insert into schema_migrations (filename, checksum) values (${file.name}, ${checksumOf(file.sql)})`;
        });
        console.log("done");
      } catch (error) {
        console.log("failed");
        const detail = error instanceof Error ? error.message : String(error);
        return fail(`${file.name} failed and was rolled back: ${detail}\nNothing after it ran. If this database was set up by hand, see --mark-applied.`);
      }
    }
    if (!options.dryRun) console.log(`Applied ${pending.length} migration${pending.length === 1 ? "" : "s"}.`);
  } finally {
    await sql`select pg_advisory_unlock(${LOCK_KEY})`.catch(() => undefined);
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
