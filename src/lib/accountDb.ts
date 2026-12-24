import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { answered, db } from "@/lib/db";
import { forgetAccess } from "@/lib/access";
import { UNREACHABLE } from "@/lib/databaseUrl";
import { NO_DATABASE, forgetPersonDatabase } from "@/lib/personDatabase";
import { readMigrations } from "@/lib/migrationFiles";
import { tablesCreatedBy, userTables, type UserTable } from "@/lib/migrations";
import { withoutSecrets, type HistoryRow, type HoldingRow } from "@/lib/account";
import { DELETED_ACTOR } from "@/lib/audit";
import { recordAudit } from "@/lib/auditDb";

/** Rows per request: Supabase answers at most 1,000 by default. */
const PAGE_SIZE = 1000;
/** Hard stop so a runaway table can't hang an export. */
const MAX_PAGES = 200;
/** Deleted last, in this order: the way to the person's own database is needed until everything in it is gone. */
const LAST = ["person_databases", "members"];

type Row = Record<string, unknown>;

/** Tables holding one person's rows, read from the migration files (so tables added by later migrations are covered). */
function accountTables(): { tables: UserTable[]; columns: Map<string, string[]> } {
  const files = readMigrations();
  const columns = new Map<string, string[]>();
  for (const file of files) for (const created of tablesCreatedBy(file.sql)) if (!columns.has(created.table)) columns.set(created.table, created.columns);
  return { tables: userTables(files), columns };
}

/** Every row of `table` where `column` = `value`, a page at a time. Tables that don't exist yet give an empty list; a database that can't be reached is an error. */
async function allRows(client: SupabaseClient, table: string, column: string, value: string, orderBy: string | null): Promise<Row[]> {
  const rows: Row[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    let query = client.from(table).select("*").eq(column, value);
    if (orderBy) query = query.order(orderBy, { ascending: true });
    const { data, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error?.code === UNREACHABLE) throw new Error(error.message);
    if (error) return rows;
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

/** Holding rows for a set of snapshots, in chunks so the request URL stays short. */
async function holdingsFor(client: SupabaseClient, snapshotIds: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (let start = 0; start < snapshotIds.length; start += 100) {
    const found = answered(await client.from("holding_snapshots").select("*").in("snapshot_id", snapshotIds.slice(start, start + 100)));
    rows.push(...((found ?? []) as Row[]));
  }
  return rows;
}

/**
 * Everything Miradhana stores for one person, as one JSON document: a list of
 * rows per table (secrets and Kite tokens left out), holdings of their
 * snapshots and their own audit entries.
 */
export async function exportAccount(email: string): Promise<Row> {
  const client = db();
  if (!client) return { configured: false };
  const { tables, columns } = accountTables();
  const exported: Record<string, Row[]> = {};
  for (const { table, userColumn } of tables) {
    const orderBy = columns.get(table)?.includes("id") ? "id" : null;
    exported[table] = (await allRows(client, table, userColumn, email, orderBy)).map((row) => withoutSecrets(row));
  }
  const snapshotIds = (exported.snapshots ?? []).map((row) => String(row.id));
  exported.holding_snapshots = await holdingsFor(client, snapshotIds);
  exported.audit_log = await allRows(client, "audit_log", "actor", email, "id");

  return { format: "miradhana-export", version: 1, exportedAt: new Date().toISOString(), email, tables: exported };
}

/** Holdings of the latest saved snapshot, for holdings.csv. */
export async function latestHoldings(email: string): Promise<(HoldingRow & { taken_at: string })[]> {
  const client = db();
  if (!client) return [];
  const snapshot = answered(await client.from("snapshots").select("id, taken_at").eq("user_id", email).order("taken_at", { ascending: false }).limit(1).maybeSingle());
  if (!snapshot) return [];
  // "*" so the broker column (migration 0010) comes along where it exists; one row per holding and broker.
  const holdings = answered(await client.from("holding_snapshots").select("*").eq("snapshot_id", snapshot.id));
  return ((holdings ?? []) as HoldingRow[]).map(({ kind, instrument_id, name, category, units, invested, current, broker }) => ({ kind, instrument_id, name, category, units, invested, current, broker: broker ?? null, taken_at: String(snapshot.taken_at) })).sort((first, second) => Number(second.current) - Number(first.current));
}

/** The money in/out log, oldest first, for history.csv. */
export async function moneyHistory(email: string): Promise<HistoryRow[]> {
  const client = db();
  if (!client) return [];
  const rows = await allRows(client, "investments", "user_id", email, "id");
  return (rows as unknown as HistoryRow[]).sort((first, second) => String(first.at).localeCompare(String(second.at)));
}

/**
 * Deletes every row that belongs to one person, in every table the
 * migrations create, plus their own audit entries; other people's audit entries that name them are
 * anonymised. Then records an anonymous "account deleted" event.
 * Returns how many rows went per table.
 */
export async function deleteAccount(email: string): Promise<{ removed: Record<string, number>; failed: string[] }> {
  const client = db();
  if (!client) return { removed: {}, failed: ["database not configured"] };
  const { tables } = accountTables();
  const removed: Record<string, number> = {};
  const failed: string[] = [];
  // Audit entries and the invite go last, so a failure part-way leaves the person able to sign in and try again.
  const ordered: { table: string; userColumn: string }[] = [
    ...tables.filter((table) => !LAST.includes(table.table)),
    { table: "audit_log", userColumn: "actor" },
    ...tables.filter((table) => LAST.includes(table.table)).sort((first, second) => LAST.indexOf(first.table) - LAST.indexOf(second.table)),
  ];
  for (const { table, userColumn } of ordered) {
    const { data, error } = await client.from(table).delete().eq(userColumn, email).select(userColumn);
    if (error) {
      // Someone who never connected a database has nothing there to delete.
      if (error.code === NO_DATABASE) continue;
      // A table from a migration that isn't applied yet simply isn't there.
      if (!/does not exist|PGRST205|Could not find the table/i.test(`${error.message} ${error.code}`)) failed.push(table);
      continue;
    }
    removed[table] = data?.length ?? 0;
  }
  // Other people's entries that name this person (e.g. "Invited ...") keep the event but not the email.
  await client.from("audit_log").update({ target: DELETED_ACTOR }).eq("target", email);
  forgetAccess(email);
  forgetPersonDatabase(email);
  const total = Object.values(removed).reduce((sum, count) => sum + count, 0);
  await recordAudit(DELETED_ACTOR, "account_deleted", { detail: { rows: total, tables: Object.keys(removed).length } });
  return { removed, failed };
}
