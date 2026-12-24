/**
 * Writes docs/database/schema.md from the SQL files in supabase/migrations/, so the
 * record of the database schema always matches what the migrations create.
 *
 *   npm run docs:schema            rewrite docs/database/schema.md
 *   npm run docs:schema -- --check exit 1 when docs/database/schema.md is out of date (CI)
 *
 * It reads the statements Miradhana's migrations use: `create table`,
 * `alter table ... add column`, `create index`, `create function` and
 * `create trigger`. Each column and index records the migration that added it.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_FOLDER = "supabase/migrations";
const OUTPUT_PATH = "docs/database/schema.md";

/** Words that start a table constraint line rather than a column. */
const CONSTRAINT_WORDS = ["primary", "unique", "check", "constraint", "foreign", "exclude"];

/** Words after a column's type that begin its details (null, default, keys, checks). */
const DETAIL_WORDS = ["not", "null", "default", "primary", "references", "check", "unique", "generated", "collate"];

/** One column of a table, with the migration that added it. */
interface ColumnRecord {
  name: string;
  type: string;
  details: string;
  note: string;
  addedIn: string;
}

/** One table: its columns, primary key and indexes, and where it was created. */
interface TableRecord {
  name: string;
  createdIn: string;
  columns: ColumnRecord[];
  tableConstraints: string[];
  indexes: string[];
}

/** What one migration file adds, for the change log at the end of the document. */
interface MigrationRecord {
  file: string;
  summary: string;
  changes: string[];
}

/** Takes the opening comment block of a migration as its summary (first paragraph). */
function readSummary(sqlText: string): string {
  const summaryLines: string[] = [];
  for (const line of sqlText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("--")) break;
    const commentText = trimmed.replace(/^--\s?/, "");
    if (commentText === "" && summaryLines.length > 0) break;
    if (commentText !== "") summaryLines.push(commentText);
  }
  return summaryLines.join(" ").replace(/\s+/g, " ");
}

/** Returns the text between the bracket at openIndex and its matching close bracket. */
function readBracketed(sqlText: string, openIndex: number): string {
  let depth = 0;
  for (let position = openIndex; position < sqlText.length; position += 1) {
    const character = sqlText[position];
    if (character === "(") depth += 1;
    if (character === ")") {
      depth -= 1;
      if (depth === 0) return sqlText.slice(openIndex + 1, position);
    }
  }
  return sqlText.slice(openIndex + 1);
}

/** Splits a column definition such as `amount numeric not null default 0` into type and details. */
function splitColumnDefinition(definition: string): { type: string; details: string } {
  const words = definition.split(/\s+/);
  const detailStart = words.findIndex((word, wordIndex) => wordIndex > 0 && DETAIL_WORDS.includes(word.toLowerCase()));
  if (detailStart === -1) return { type: words.join(" "), details: "" };
  return { type: words.slice(0, detailStart).join(" "), details: words.slice(detailStart).join(" ") };
}

/** Reads the columns and table constraints out of a `create table` body. */
function readTableBody(body: string, migrationFile: string): Pick<TableRecord, "columns" | "tableConstraints"> {
  const columns: ColumnRecord[] = [];
  const tableConstraints: string[] = [];
  for (const rawLine of body.split("\n")) {
    const commentStart = rawLine.indexOf("--");
    const note = commentStart === -1 ? "" : rawLine.slice(commentStart + 2).trim();
    const definition = (commentStart === -1 ? rawLine : rawLine.slice(0, commentStart)).trim().replace(/,$/, "").trim();
    if (definition === "") continue;
    const firstWord = definition.split(/\s+/)[0].toLowerCase();
    if (CONSTRAINT_WORDS.includes(firstWord)) {
      tableConstraints.push(definition);
      continue;
    }
    if (!/^[a-z_][a-z0-9_]*$/i.test(firstWord)) continue;
    const { type, details } = splitColumnDefinition(definition.slice(firstWord.length).trim());
    columns.push({ name: firstWord, type, details, note, addedIn: migrationFile });
  }
  return { columns, tableConstraints };
}

/** Removes `--` comments outside table bodies so commented-out SQL is not read. */
function withoutLineComments(sqlText: string): string {
  return sqlText
    .split("\n")
    .map((line) => (line.trim().startsWith("--") ? "" : line))
    .join("\n");
}

/** Reads every migration and builds the tables and the change log. */
function readMigrations(): { tables: Map<string, TableRecord>; migrations: MigrationRecord[]; functions: string[] } {
  const tables = new Map<string, TableRecord>();
  const migrations: MigrationRecord[] = [];
  const functions: string[] = [];
  const migrationFiles = readdirSync(MIGRATIONS_FOLDER).filter((file) => file.endsWith(".sql")).sort();

  for (const migrationFile of migrationFiles) {
    const originalText = readFileSync(join(MIGRATIONS_FOLDER, migrationFile), "utf8");
    const sqlText = withoutLineComments(originalText);
    const migration: MigrationRecord = { file: migrationFile, summary: readSummary(originalText), changes: [] };

    for (const match of sqlText.matchAll(/create table (?:if not exists )?([a-z_][a-z0-9_]*)\s*\(/gi)) {
      const tableName = match[1].toLowerCase();
      const openIndex = (match.index ?? 0) + match[0].length - 1;
      const { columns, tableConstraints } = readTableBody(readBracketed(sqlText, openIndex), migrationFile);
      if (!tables.has(tableName)) {
        tables.set(tableName, { name: tableName, createdIn: migrationFile, columns, tableConstraints, indexes: [] });
        migration.changes.push(`New table \`${tableName}\` (${columns.length} columns)`);
      }
    }

    for (const match of sqlText.matchAll(/alter table (?:if exists )?([a-z_][a-z0-9_]*)\s+add column (?:if not exists )?([a-z_][a-z0-9_]*)\s+([^;]+);/gi)) {
      const tableName = match[1].toLowerCase();
      const { type, details } = splitColumnDefinition(match[3].trim().replace(/\s+/g, " "));
      const table = tables.get(tableName);
      if (table && !table.columns.some((column) => column.name === match[2])) {
        table.columns.push({ name: match[2], type, details, note: "", addedIn: migrationFile });
      }
      migration.changes.push(`New column \`${tableName}.${match[2]}\` (${type})`);
    }

    for (const match of sqlText.matchAll(/create (unique )?index (?:if not exists )?([a-z_][a-z0-9_]*)\s+on\s+([a-z_][a-z0-9_]*)\s*(\([^;]+\))/gi)) {
      const tableName = match[3].toLowerCase();
      const indexText = `${match[1] ? "unique " : ""}\`${match[2]}\` on ${match[4].trim()}`;
      tables.get(tableName)?.indexes.push(`${indexText}, from ${migrationFile}`);
      migration.changes.push(`New ${match[1] ? "unique " : ""}index \`${match[2]}\` on \`${tableName}\``);
    }

    for (const match of sqlText.matchAll(/create (?:or replace )?function ([a-z_][a-z0-9_]*)\s*\(([^)]*)\)/gi)) {
      const signature = `${match[1]}(${match[2].replace(/\s+/g, " ").trim()})`;
      if (!functions.some((existing) => existing.startsWith(`\`${match[1]}(`))) functions.push(`\`${signature}\`, from ${migrationFile}`);
      migration.changes.push(`Function \`${match[1]}\``);
    }

    for (const match of sqlText.matchAll(/create trigger ([a-z_][a-z0-9_]*)\s+([^;]+?)\son\s+([a-z_][a-z0-9_]*)/gi)) {
      migration.changes.push(`Trigger \`${match[1]}\` on \`${match[3]}\``);
    }

    if (migration.changes.length === 0) migration.changes.push("No new tables, columns or indexes (data, policies or settings only)");
    migrations.push(migration);
  }
  return { tables, migrations, functions };
}

/** Escapes the pipe character so a value can sit inside a markdown table cell. */
function cell(text: string): string {
  return text.replace(/\|/g, "\\|");
}

/** Builds the full text of docs/database/schema.md. */
function renderDocument(): string {
  const { tables, migrations, functions } = readMigrations();
  const output: string[] = [
    "# Miradhana database",
    "",
    "<!-- Generated by `npm run docs:schema` from supabase/migrations/. Do not edit by hand: change a migration and run it again. CI fails when this file is out of date. -->",
    "",
    "The schema the migrations in `supabase/migrations/` create, table by table, and a change log by migration.",
    "Every table has row level security on with no policies: only the server, with the service role key, reads or writes it,",
    "and every query is filtered to the signed-in person (`requireUser()`). See `docs/reference/api.md` for the routes that use these tables.",
    "",
    "## Tables",
    "",
  ];
  for (const table of [...tables.values()].sort((first, second) => first.name.localeCompare(second.name))) {
    output.push(`- [\`${table.name}\`](#${table.name})`);
  }
  output.push("");

  for (const table of [...tables.values()].sort((first, second) => first.name.localeCompare(second.name))) {
    output.push(`### ${table.name}`, "", `Created in \`${table.createdIn}\`.`, "");
    output.push("| Column | Type | Details | Note | Added in |", "| --- | --- | --- | --- | --- |");
    for (const column of table.columns) {
      output.push(`| \`${column.name}\` | ${cell(column.type)} | ${cell(column.details)} | ${cell(column.note)} | ${column.addedIn.replace(/\.sql$/, "")} |`);
    }
    output.push("");
    if (table.tableConstraints.length > 0) output.push(`Constraints: ${table.tableConstraints.map((constraint) => `\`${constraint}\``).join("; ")}.`, "");
    if (table.indexes.length > 0) output.push("Indexes:", "", ...table.indexes.map((index) => `- ${index}`), "");
  }

  output.push("## Functions", "", ...functions.map((signature) => `- ${signature}`), "");
  output.push("## Change log by migration", "", "Applied in order by `npm run db:migrate` (ledger table `schema_migrations`).", "");
  for (const migration of migrations) {
    output.push(`### ${migration.file}`, "");
    if (migration.summary) output.push(migration.summary, "");
    output.push(...migration.changes.map((change) => `- ${change}`), "");
  }
  return `${output.join("\n").trimEnd()}\n`;
}

const documentText = renderDocument();
if (process.argv.includes("--check")) {
  let currentText = "";
  try {
    currentText = readFileSync(OUTPUT_PATH, "utf8");
  } catch {
    currentText = "";
  }
  if (currentText !== documentText) {
    console.error(`${OUTPUT_PATH} is out of date with supabase/migrations/. Run \`npm run docs:schema\` and commit the result.`);
    process.exit(1);
  }
  console.log(`${OUTPUT_PATH} matches the migrations.`);
} else {
  writeFileSync(OUTPUT_PATH, documentText);
  console.log(`Wrote ${OUTPUT_PATH}.`);
}
