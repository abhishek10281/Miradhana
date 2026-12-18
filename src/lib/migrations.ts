/**
 * Database migrations: pure helpers shared by `npm run db:migrate`
 * (scripts/db-migrate.ts), the setup check and account export/deletion.
 * No database or file access here, so everything is unit-tested.
 */
import { createHash } from "node:crypto";

/** One file from `supabase/migrations/`, with its SQL text. */
export interface MigrationFile {
  /** file name, e.g. `0005_platform.sql` */
  name: string;
  sql: string;
}

/** A table that holds rows belonging to one signed-in person, and the column that says whose. */
export interface UserTable {
  table: string;
  /** `user_id` for most tables; `email` for `members` */
  userColumn: string;
  /** the migration file that creates it */
  migration: string;
}

/** Migration file names look like `0007_short_name.sql`. */
const MIGRATION_NAME = /^\d{4}_[a-z0-9_]+\.sql$/;

/** The migration files among `names`, in the order they must run (by number, then name). */
export function migrationOrder(names: string[]): string[] {
  return names.filter((name) => MIGRATION_NAME.test(name)).sort((first, second) => first.localeCompare(second));
}

/** Files not yet recorded in `schema_migrations`, in run order. */
export function pendingMigrations(files: MigrationFile[], appliedNames: Iterable<string>): MigrationFile[] {
  const applied = new Set(appliedNames);
  const ordered = migrationOrder(files.map((file) => file.name));
  return ordered.filter((name) => !applied.has(name)).map((name) => files.find((file) => file.name === name)!);
}

/** sha256 of a migration's text, recorded when it runs so later edits can be spotted. */
export const checksumOf = (sql: string) => createHash("sha256").update(sql).digest("hex");

/** Recorded migrations whose file changed since they ran (checksums differ). Hand-marked rows have no checksum and are skipped. */
export function changedSinceApplied(files: MigrationFile[], applied: { filename: string; checksum: string | null }[]): string[] {
  return applied
    .filter((row) => row.checksum)
    .filter((row) => {
      const file = files.find((candidate) => candidate.name === row.filename);
      return file && checksumOf(file.sql) !== row.checksum;
    })
    .map((row) => row.filename);
}

/** Removes `-- line` and `/* block *\/` comments so table parsing isn't fooled by commented-out SQL. */
const withoutComments = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");

/** Tables a migration creates (`create table [if not exists] name (...)`), with their column names. */
export function tablesCreatedBy(sql: string): { table: string; columns: string[] }[] {
  const text = withoutComments(sql);
  const tables: { table: string; columns: string[] }[] = [];
  const header = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi;
  for (let match = header.exec(text); match; match = header.exec(text)) {
    // Walk to the matching closing parenthesis, then split the body on top-level commas.
    let depth = 1;
    let index = header.lastIndex;
    let part = "";
    let inQuotes = false;
    const parts: string[] = [];
    for (; index < text.length && depth > 0; index++) {
      const character = text[index];
      if (character === "'") inQuotes = !inQuotes;
      if (!inQuotes && character === "(") depth++;
      if (!inQuotes && character === ")") depth--;
      if (!inQuotes && depth === 1 && character === ",") {
        parts.push(part);
        part = "";
      } else if (depth > 0) part += character;
    }
    parts.push(part);
    const columns = parts
      .map((piece) => piece.trim().split(/\s+/)[0]?.replace(/"/g, "").toLowerCase() ?? "")
      .filter((word) => word && !["primary", "unique", "check", "constraint", "foreign", "exclude"].includes(word));
    tables.push({ table: match[1].toLowerCase(), columns });
  }
  return tables;
}

/**
 * Every table that holds one person's rows, found from the migrations
 * themselves so tables added later are exported and deleted too: any table
 * with a `user_id` column, plus `members` (keyed by `email`). Tables that hang
 * off another by foreign key (holding_snapshots) go with their parent.
 */
export function userTables(files: MigrationFile[]): UserTable[] {
  const found = new Map<string, UserTable>();
  for (const name of migrationOrder(files.map((file) => file.name))) {
    const file = files.find((candidate) => candidate.name === name)!;
    for (const { table, columns } of tablesCreatedBy(file.sql)) {
      if (found.has(table)) continue;
      if (columns.includes("user_id")) found.set(table, { table, userColumn: "user_id", migration: name });
      else if (table === "members") found.set(table, { table, userColumn: "email", migration: name });
    }
  }
  return [...found.values()];
}

/** How a migration stands on a database: recorded by db:migrate, present (its tables exist) but not recorded, or missing. */
export type MigrationState = "recorded" | "present" | "missing" | "unknown";

/** Per-file status for the setup check, from the ledger and which tables exist. */
export function migrationStates(files: MigrationFile[], recorded: Iterable<string>, existingTables: Iterable<string> | null): { name: string; state: MigrationState; tables: string[] }[] {
  const recordedSet = new Set(recorded);
  const existing = existingTables ? new Set(existingTables) : null;
  return migrationOrder(files.map((file) => file.name)).map((name) => {
    const tables = tablesCreatedBy(files.find((file) => file.name === name)!.sql).map((created) => created.table);
    if (recordedSet.has(name)) return { name, state: "recorded" as const, tables };
    if (!existing || !tables.length) return { name, state: "unknown" as const, tables };
    return { name, state: tables.every((table) => existing.has(table)) ? ("present" as const) : ("missing" as const), tables };
  });
}

/** True when the database lacks Supabase's role names (plain Postgres), so `supabase/plain-postgres-roles.sql` must run first. */
export const needsSupabaseRoles = (roleNames: string[]) => !["anon", "authenticated", "service_role"].every((role) => roleNames.includes(role));

/** Options for `npm run db:migrate`. */
export interface MigrateOptions {
  /** only show what would run */
  dryRun: boolean;
  /** record files as applied without running them (databases set up by hand); `all` or up to a number like `0004` */
  markApplied: "all" | string | null;
  help: boolean;
}

/** Reads `npm run db:migrate -- [--dry-run] [--mark-applied[=0004]] [--help]`. Unknown flags are an error. */
export function parseMigrateArgs(args: string[]): MigrateOptions | { error: string } {
  const options: MigrateOptions = { dryRun: false, markApplied: null, help: false };
  for (const argument of args) {
    if (argument === "--dry-run") options.dryRun = true;
    else if (argument === "--help" || argument === "-h") options.help = true;
    else if (argument === "--mark-applied") options.markApplied = "all";
    else if (argument.startsWith("--mark-applied=")) {
      const upTo = argument.slice("--mark-applied=".length);
      if (!/^\d{4}$/.test(upTo)) return { error: `--mark-applied takes a four-digit number like 0004, not "${upTo}"` };
      options.markApplied = upTo;
    } else return { error: `unknown option ${argument}` };
  }
  return options;
}

/** The files `--mark-applied` records: all of them, or those numbered up to and including `upTo`. */
export function filesToMark(files: MigrationFile[], markApplied: "all" | string): MigrationFile[] {
  const ordered = pendingMigrations(files, []);
  return markApplied === "all" ? ordered : ordered.filter((file) => file.name.slice(0, 4) <= markApplied);
}

/** Where to connect, for messages: host and database name only, never the password. */
export function describeDatabaseUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}${parsed.pathname || ""}`;
  } catch {
    return "(unreadable DATABASE_URL)";
  }
}
