import "server-only";
import { storageMode } from "@/lib/config";
import { db } from "@/lib/db";
import { NO_ACCESS, type DatabaseKind } from "@/lib/databaseUrl";
import { currentDatabase } from "@/lib/ownDatabase";
import { readMigrations } from "@/lib/migrationFiles";
import { migrationStates, tablesCreatedBy } from "@/lib/migrations";
import { scrubErrorText } from "@/lib/errorReports";
import { migrationChecks, type SetupCheck } from "@/lib/setupCheck";

/** A PostgREST or Postgres error that proves the database answered (as opposed to a network failure). */
const answeredByDatabase = (error: { code?: string; message?: string }) => /^(PGRST|42|fake)/.test(error.code ?? "") || /does not exist|relation|schema cache/i.test(error.message ?? "");

/** The kind of database in use; one that can't be read counts as Postgres, and the check then says it can't be reached. */
function kindInUse(): DatabaseKind {
  try {
    return storageMode() === "own" ? (currentDatabase()?.settings.kind ?? "postgres") : "postgres";
  } catch {
    return "postgres";
  }
}

/**
 * Database part of the setup check: is it reachable, which migrations are in
 * place (from `schema_migrations`, or by probing each migration's tables), and
 * which tables exist. Never returns connection details.
 */
export async function databaseChecks(): Promise<{ database: SetupCheck; migrations: SetupCheck[]; ledgerFound: boolean }> {
  const files = readMigrations(kindInUse());
  const client = db();
  if (!client) {
    return {
      database: { id: "database", label: "Database", status: "missing", detail: "Not configured.", fix: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." },
      migrations: migrationChecks(migrationStates(files, [], null), false),
      ledgerFound: false,
    };
  }
  const started = Date.now();
  const { error: pingError } = await client.from("members").select("email").limit(1);
  const elapsed = Date.now() - started;
  if (pingError && !answeredByDatabase(pingError)) {
    return {
      database: { id: "database", label: "Database", status: "missing", detail: `Couldn't reach it: ${scrubErrorText(pingError.message ?? "no answer")}`, fix: "Check SUPABASE_URL, that the project isn't paused, and the service role key." },
      migrations: migrationChecks(migrationStates(files, [], null), false),
      ledgerFound: false,
    };
  }
  if (pingError?.code === NO_ACCESS) {
    return {
      database: { id: "database", label: "Database", status: "missing", detail: "It answers, but won't let Miradhana use its tables.", fix: "Run `npm run db:migrate` from the latest version, with DATABASE_URL set: it gives the server access (0013_server_access.sql)." },
      migrations: migrationChecks(migrationStates(files, [], null), false),
      ledgerFound: false,
    };
  }
  const tableNames = [...new Set(files.flatMap((file) => tablesCreatedBy(file.sql).map((created) => created.table)))];
  const probes = await Promise.all(tableNames.map(async (table) => ({ table, exists: !(await client.from(table).select("*").limit(0)).error })));
  const existing = probes.filter((probe) => probe.exists).map((probe) => probe.table);
  const { data: ledger, error: ledgerError } = await client.from("schema_migrations").select("filename");
  const recorded = ledgerError ? [] : ((ledger ?? []) as { filename: string }[]).map((row) => row.filename);
  return {
    database: { id: "database", label: "Database", status: "ok", detail: `Reachable (answered in ${elapsed} ms).` },
    migrations: migrationChecks(migrationStates(files, recorded, existing), !ledgerError),
    ledgerFound: !ledgerError,
  };
}
