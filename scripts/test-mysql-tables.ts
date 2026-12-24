/*
 * MySQL's tables (database/mysql/) must keep up with the Postgres migrations:
 * the same tables, columns, primary keys and required columns. A migration
 * that adds one and forgets MySQL fails here.
 */
import { PGlite } from "@electric-sql/pglite";
import { readMigrations } from "../src/lib/migrationFiles";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

/** Reads `create table` and `alter table ... add column` as database/mysql/ writes them: one column or key per line. */
function mysqlTables(): Map<string, string[]> {
  const tables = new Map<string, string[]>();
  for (const { sql } of readMigrations("mysql")) {
    for (const [, table, body] of sql.replaceAll("`", "").matchAll(/^create table if not exists (\w+) \(\n([\s\S]*?)\n\) engine/gm)) {
      const lines = body.split("\n").map((part) => part.trim().replace(/,$/, ""));
      const inline = lines.find((part) => /^\w+ .*primary key/.test(part))?.split(" ")[0];
      const key = lines.find((part) => part.startsWith("primary key"))?.match(/\((.*)\)/)?.[1].split(", ") ?? [inline ?? "none"];
      const columns = lines.filter((part) => !/^(primary key|index|foreign key|unique) ?/.test(part));
      tables.set(table, [...columns.map((part) => `${part.split(" ")[0]}${/not null|primary key/.test(part) ? " required" : ""}`), `key ${key.join("+")}`].sort());
    }
    for (const [, table, column, details] of sql.replaceAll("`", "").matchAll(/^alter table (\w+) add column (\w+) (.*);/gm)) tables.get(table)?.push(`${column}${/not null/.test(details) ? " required" : ""}`);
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
  const expected = new Map<string, string[]>();
  for (const { table, entry } of [...columns, ...keys]) expected.set(table, [...(expected.get(table) ?? []), entry].sort());
  const actual = mysqlTables();
  ok(expected.size > 20 && [...expected.keys()].sort().join() === [...actual.keys()].sort().join(), `the same ${expected.size} tables`);
  for (const [table, entries] of expected) {
    const found = (actual.get(table) ?? []).sort();
    if (entries.join() !== found.join()) ok(false, `${table}: missing ${entries.filter((entry) => !found.includes(entry)).join(", ") || "nothing"}; extra ${found.filter((entry) => !entries.includes(entry)).join(", ") || "nothing"}`);
  }
  ok(!fail, "the same columns, required columns and primary keys");
  const last = migrations.at(-1)!.name.slice(0, 4);
  ok(readMigrations("mysql").at(-1)!.name.startsWith(last) || migrations.filter((file) => file.name > readMigrations("mysql").at(-1)!.name).every((file) => !/alter table|create table/i.test(file.sql)), `MySQL's files reach migration ${last}`);
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main();
