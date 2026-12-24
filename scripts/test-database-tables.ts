/*
 * The tables for the other databases (database/<kind>/) must keep up with the Postgres migrations:
 * the same tables, columns, primary keys and required columns. A migration
 * that adds one and forgets them fails here.
 */
import { PGlite } from "@electric-sql/pglite";
import type { DatabaseKind } from "../src/lib/databaseUrl";
import { readMigrations } from "../src/lib/migrationFiles";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

/** Reads `create table` and `alter table ... add column` as database/<kind>/ writes them: one column or key per line. */
function tablesIn(kind: DatabaseKind): Map<string, string[]> {
  const tables = new Map<string, string[]>();
  for (const { sql } of readMigrations(kind)) {
    for (const [, table, body] of sql.replace(/[`"]/g, "").matchAll(/^create table if not exists (\w+) \(\n([\s\S]*?)\n\)(?: engine|;)/gm)) {
      const lines = body.split("\n").map((part) => part.trim().replace(/,$/, ""));
      const inline = lines.find((part) => /^\w+ .*primary key/.test(part))?.split(" ")[0];
      const key = lines.find((part) => part.startsWith("primary key"))?.match(/\((.*)\)/)?.[1].split(", ") ?? [inline ?? "none"];
      const columns = lines.filter((part) => !/^(primary key|index|foreign key|unique) ?/.test(part));
      tables.set(table, [...columns.map((part) => `${part.split(" ")[0]}${/not null|primary key/.test(part) ? " required" : ""}`), `key ${key.join("+")}`].sort());
    }
    for (const [, table, column, details] of sql.replace(/[`"]/g, "").matchAll(/^alter table (\w+) add column (\w+) (.*);/gm)) tables.get(table)?.push(`${column}${/not null/.test(details) ? " required" : ""}`);
  }
  return tables;
}

async function main() {
  const database = new PGlite();
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`create role ${role}`);
  const migrations = readMigrations();
  for (const migration of migrations) await database.exec(migration.sql);
  const columns = (await database.query<{ table: string; entry: string }>(`select table_name as table, column_name || case is_nullable when 'NO' then ' required' else '' end as entry from information_schema.columns where table_schema = 'public'`)).rows;
  const keys = (
    await database.query<{ table: string; entry: string }>(
      `select conrelid::regclass::text as table, 'key ' || (select string_agg(attname, '+' order by position) from unnest(conkey) with ordinality as part (number, position) join pg_attribute on attrelid = conrelid and attnum = number) as entry from pg_constraint where contype = 'p' and connamespace = 'public'::regnamespace`,
    )
  ).rows;
  const closed = (
    await database.query<{ table: string }>(
      `select relname as table from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not (has_table_privilege('service_role', oid, 'select') and has_table_privilege('service_role', oid, 'insert') and has_table_privilege('service_role', oid, 'update') and has_table_privilege('service_role', oid, 'delete'))`,
    )
  ).rows.map((row) => row.table);
  ok(closed.length === 0, `Supabase's server key may use every table${closed.length ? `, but not ${closed.join(", ")}: grant them to service_role in the migration` : ""}`);
  const open = (await database.query<{ table: string }>(`select relname as table from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and (has_table_privilege('anon', oid, 'select') or has_table_privilege('authenticated', oid, 'select'))`)).rows;
  ok(open.length === 0, "and no key a browser could hold may read any");
  const expected = new Map<string, string[]>();
  for (const { table, entry } of [...columns, ...keys]) expected.set(table, [...(expected.get(table) ?? []), entry].sort());
  for (const kind of ["mysql", "sqlite"] as const) compare(kind, expected, migrations);
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

function compare(kind: DatabaseKind, expected: Map<string, string[]>, migrations: { name: string; sql: string }[]) {
  const failedBefore = fail;
  const actual = tablesIn(kind);
  ok(expected.size > 20 && [...expected.keys()].sort().join() === [...actual.keys()].sort().join(), `${kind}: the same ${expected.size} tables`);
  for (const [table, entries] of expected) {
    const found = (actual.get(table) ?? []).sort();
    if (entries.join() !== found.join()) ok(false, `${kind} ${table}: missing ${entries.filter((entry) => !found.includes(entry)).join(", ") || "nothing"}; extra ${found.filter((entry) => !entries.includes(entry)).join(", ") || "nothing"}`);
  }
  ok(fail === failedBefore, `${kind}: the same columns, required columns and primary keys`);
  const last = migrations.at(-1)!.name.slice(0, 4);
  ok(readMigrations(kind).at(-1)!.name.startsWith(last) || migrations.filter((file) => file.name > readMigrations(kind).at(-1)!.name).every((file) => !/alter table|create table/i.test(file.sql)), `${kind}: the files reach migration ${last}`);
}

main();
