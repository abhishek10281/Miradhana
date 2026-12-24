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
import postgres from "postgres";
import { readMigrations } from "../src/lib/migrationFiles";
import { appliedMigrations, applyMigration, MigrationFailed, prepareMigrations, withMigrationLock } from "../src/lib/migrationRunner";
import { changedSinceApplied, describeDatabaseUrl, filesToMark, parseMigrateArgs, pendingMigrations } from "../src/lib/migrations";

const USAGE = `Usage: DATABASE_URL=postgresql://user:password@host:5432/postgres npm run db:migrate [-- options]

Options:
  --dry-run              list what would run, change nothing
  --mark-applied         record every migration as applied without running it
  --mark-applied=0004    record migrations up to 0004 as applied (for databases set up by hand)
  --help                 this text

Supabase: use the connection string from Project settings > Database (session
pooler or direct connection). Plain Postgres works too.`;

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
    await withMigrationLock(sql, async () => {
    if (!options.dryRun && (await prepareMigrations(sql))) console.log("Plain Postgres: created the Supabase role names the migrations use (supabase/plain-postgres-roles.sql).");
    const applied = await appliedMigrations(sql);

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
        await applyMigration(sql, file);
        console.log("done");
      } catch (error) {
        console.log("failed");
        const cause = error instanceof MigrationFailed ? error.cause : error;
        const detail = cause instanceof Error ? cause.message : String(cause);
        return fail(`${file.name} failed and was rolled back: ${detail}\nNothing after it ran. If this database was set up by hand, see --mark-applied.`);
      }
    }
    if (!options.dryRun) console.log(`Applied ${pending.length} migration${pending.length === 1 ? "" : "s"}.`);
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
