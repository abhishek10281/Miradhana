/**
 * Answers the requests supabase-js makes (src/lib/restCall.ts) from a database
 * other than Postgres, with the same results as src/lib/postgrest.ts gives on Postgres.
 * What Postgres does in one statement or in functions happens here inside one
 * transaction: returning changed rows, saving a snapshot, and keeping the
 * history of synced settings. The few words the databases disagree on come from
 * a dialect: src/lib/mysqlDb.ts and src/lib/sqliteDb.ts each have one.
 */
import { randomUUID } from "node:crypto";
import { parseRestCall, plainName, restAnswer, rowsAnswer, type RestCall, type RestFilter } from "./restCall";
import { snapshotWrites, type SavedHoldingRow, type SavedSipRow, type SnapshotPayload } from "./snapshotWrites";

type RowValues = Record<string, unknown>;

/** Runs one statement; rows for a select, nothing for a change. */
export interface TableRunner {
  query: (sql: string, values?: unknown[]) => Promise<RowValues[]>;
}

/** A database that can also run several statements together, all or nothing. */
export interface TableDatabase extends TableRunner {
  transaction: <Result>(work: (runner: TableRunner) => Promise<Result>) => Promise<Result>;
}

/** How a column's values travel between JavaScript and the database. */
export type ColumnKind = "json" | "boolean" | "time" | "date" | "number" | "text";

/** Every column's kind and whether it may be empty, by `table.column`. */
export type TableSchema = Map<string, { kind: ColumnKind; nullable: boolean }>;

/** What differs between the databases that share this module. */
export interface TableDialect {
  /** reads every column of the connected database */
  readSchema: (database: TableRunner) => Promise<TableSchema>;
  /** the names of its tables */
  tableNames: (database: TableRunner) => Promise<string[]>;
  /** puts a name in this database's quotes */
  quote: (name: string) => string;
  /** ends an insert that replaces the rows already there: the columns that identify a row, and those to replace */
  replace: (keys: string[], columns: string[]) => string;
  /** ends a select that keeps other changes to the same rows waiting */
  lock: string;
  /** how many values one statement takes */
  maxValues: number;
  toDatabase: (kind: ColumnKind, value: unknown) => string | number | null;
  fromDatabase: (kind: ColumnKind, value: unknown) => unknown;
  /** the database's error in Postgres's words, or null when the connection failed rather than the query */
  queryError: (error: unknown) => { message: string; code: string } | null;
}

const OPERATORS: Record<string, string> = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };

/** JSON text that is the same whatever the order of the keys, to tell whether a setting really changed. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, part: unknown) => (part && typeof part === "object" && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([first], [second]) => (first < second ? -1 : 1))) : part));

/** The statements one table needs, with its values converted both ways. */
class TableAccess {
  constructor(
    private readonly runner: TableRunner,
    private readonly schema: TableSchema,
    private readonly dialect: TableDialect,
    private readonly table: string,
  ) {}

  private quote = (name: string) => this.dialect.quote(plainName(name));

  private kind = (column: string) => this.schema.get(`${this.table}.${column}`)?.kind ?? "text";

  private where(filters: RestFilter[], values: unknown[]): string {
    const parts = filters.map(({ column, operator, value, values: several }) => {
      const kind = this.kind(column);
      if (operator === "is") return `${this.quote(column)} is ${value === "null" ? "null" : value === "true" ? "true" : "false"}`;
      if (operator === "in") return `${this.quote(column)} in (${several.map((item) => (values.push(this.dialect.toDatabase(kind, item)), "?")).join(", ")})`;
      values.push(this.dialect.toDatabase(kind, value));
      return `${this.quote(column)} ${OPERATORS[operator]} ?`;
    });
    return parts.length ? ` where ${parts.join(" and ")}` : "";
  }

  async select(call: Pick<RestCall, "filters"> & Partial<Pick<RestCall, "columns" | "order" | "limit" | "offset">>, lock = false): Promise<RowValues[]> {
    const values: unknown[] = [];
    let sql = `select ${call.columns?.map(this.quote).join(", ") || "*"} from ${this.quote(this.table)}${this.where(call.filters, values)}`;
    // Postgres puts empty values last going up and first going down; the others do the opposite.
    const order = (call.order ?? []).flatMap(({ column, descending }) => {
      const direction = descending ? "desc" : "asc";
      const nullable = this.schema.get(`${this.table}.${column}`)?.nullable;
      return [...(nullable ? [`${this.quote(column)} is null ${direction}`] : []), `${this.quote(column)} ${direction}`];
    });
    if (order.length) sql += ` order by ${order.join(", ")}`;
    if (call.limit != null || call.offset != null) sql += ` limit ${call.limit ?? Number.MAX_SAFE_INTEGER} offset ${call.offset ?? 0}`;
    const rows = await this.runner.query(lock ? sql + this.dialect.lock : sql, values);
    return rows.map((row) => Object.fromEntries(Object.entries(row).map(([column, value]) => [column, this.dialect.fromDatabase(this.kind(column), value)])));
  }

  /** Inserts rows; `updateKeys` replaces the ones already there instead of failing. */
  async insert(rows: RowValues[], updateKeys: string[] | null = null) {
    if (!rows.length) return;
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const updates = updateKeys && columns.filter((column) => !updateKeys.includes(column));
    const ending = updateKeys && updates ? this.dialect.replace(updateKeys.map(this.quote), (updates.length ? updates : [columns[0]]).map(this.quote)) : "";
    const atOnce = Math.max(1, Math.floor(this.dialect.maxValues / columns.length));
    for (let start = 0; start < rows.length; start += atOnce) {
      const batch = rows.slice(start, start + atOnce);
      const values = batch.flatMap((row) => columns.map((column) => this.dialect.toDatabase(this.kind(column), row[column])));
      await this.runner.query(`insert into ${this.quote(this.table)} (${columns.map(this.quote).join(", ")}) values ${batch.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ")}${ending}`, values);
    }
  }

  async update(change: RowValues, filters: RestFilter[]) {
    const columns = Object.keys(change);
    const values: unknown[] = columns.map((column) => this.dialect.toDatabase(this.kind(column), change[column]));
    await this.runner.query(`update ${this.quote(this.table)} set ${columns.map((column) => `${this.quote(column)} = ?`).join(", ")}${this.where(filters, values)}`, values);
  }

  async remove(filters: RestFilter[]) {
    const values: unknown[] = [];
    await this.runner.query(`delete from ${this.quote(this.table)}${this.where(filters, values)}`, values);
  }

  /** What identifies a row by these columns, whichever side its values came from. */
  keyOf = (row: RowValues, columns: string[]) => JSON.stringify(columns.map((column) => this.dialect.toDatabase(this.kind(column), row[column])));

  /** The saved rows, locked, that share these columns with any of the given ones. */
  async matching(rows: RowValues[], columns: string[]): Promise<Map<string, RowValues>> {
    const filters = columns.map((column) => ({ column, operator: "in" as const, value: "", values: [...new Set(rows.map((row) => String(row[column])))] }));
    return new Map((await this.select({ filters }, true)).map((row) => [this.keyOf(row, columns), row]));
  }
}

const equals = (column: string, value: string): RestFilter => ({ column, operator: "eq", value, values: [value] });

/** `ingest_snapshot` for this database: reads what is saved, locks it, and writes everything the snapshot adds. */
async function ingestSnapshot(table: (name: string) => TableAccess, body: RowValues): Promise<string> {
  const userId = String(body.p_user ?? "");
  const payload = (body.payload ?? {}) as SnapshotPayload;
  const now = new Date();
  const mine = equals("user_id", userId);
  const [last] = await table("snapshots").select({ columns: ["id"], filters: [mine, { column: "taken_at", operator: "lt", value: payload.taken_at ?? now.toISOString(), values: [] }], order: [{ column: "taken_at", descending: true }], limit: 1 }, true);
  const previous = last ? ((await table("holding_snapshots").select({ filters: [equals("snapshot_id", String(last.id))] })) as unknown as SavedHoldingRow[]) : null;
  const savedSips = (await table("sips").select({ filters: [mine] }, true)) as unknown as SavedSipRow[];
  const writes = snapshotWrites({ userId, snapshotId: randomUUID(), now, payload, previous, savedSips });
  await table("snapshots").insert([writes.snapshot]);
  await table("holding_snapshots").insert(writes.holdings);
  await table("investments").insert(writes.investments);
  await table("sip_events").insert(writes.sipEvents);
  await table("sips").insert(writes.sips, ["user_id", "fund_id"]);
  return String(writes.snapshot.id);
}

/** Inserts what a call asks for and returns the rows that were really added or changed. */
async function insertRows(call: RestCall, table: (name: string) => TableAccess): Promise<RowValues[]> {
  const target = table(call.name);
  if (call.onConflict === "fail") {
    await target.insert(call.rows);
    return call.rows;
  }
  const keys = call.conflictColumns;
  if (call.onConflict === "skip") {
    const seen = new Set((await target.matching(call.rows, keys)).keys());
    const fresh = call.rows.filter((row) => !seen.has(target.keyOf(row, keys)) && seen.add(target.keyOf(row, keys)));
    await target.insert(fresh);
    return fresh;
  }
  // Postgres keeps this history with a trigger; many hosted MySQL servers don't let you create one, so it happens here for every other database.
  const before = call.name === "app_state" ? await target.matching(call.rows, keys) : null;
  await target.insert(call.rows, keys);
  if (before) {
    const changed = call.rows.filter((row) => !before.has(target.keyOf(row, keys)) || canonical(before.get(target.keyOf(row, keys))!.value) !== canonical(row.value));
    await table("app_state_history").insert(changed.map((row) => ({ user_id: row.user_id, key: row.key, value: row.value, changed_at: row.updated_at ?? new Date().toISOString() })));
  }
  return call.rows;
}

/** Answers one request. A query the database refuses is a 400, as from PostgREST; a lost connection is thrown. */
export async function handleTableRest(database: TableDatabase, schema: TableSchema, dialect: TableDialect, request: Request): Promise<Response> {
  try {
    const call = await parseRestCall(request);
    if (!call) return restAnswer(404, { message: "not found" });
    if (call.method === "GET") return rowsAnswer(call, await new TableAccess(database, schema, dialect, call.name).select(call));
    if (call.method === "POST" && !call.rows.length) return restAnswer(201, []);
    if (call.method === "RPC" && call.name !== "ingest_snapshot") return restAnswer(404, { message: "function does not exist", code: "PGRST202" });
    return await database.transaction(async (runner) => {
      const table = (name: string) => new TableAccess(runner, schema, dialect, name);
      if (call.method === "RPC") return restAnswer(200, await ingestSnapshot(table, call.body));
      if (call.method === "POST") {
        const rows = await insertRows(call, table);
        return call.wantsRows ? rowsAnswer(call, rows) : restAnswer(201);
      }
      const target = table(call.name);
      const touched = call.wantsRows ? await target.select({ filters: call.filters }, true) : [];
      if (call.method === "PATCH") await target.update(call.body, call.filters);
      else await target.remove(call.filters);
      return call.wantsRows ? rowsAnswer(call, touched.map((row) => ({ ...row, ...call.body }))) : restAnswer(204);
    });
  } catch (error) {
    // Without a code it's Miradhana's own refusal, such as a name that isn't plain.
    const refused = (error as { code?: string }).code ? dialect.queryError(error) : { message: String((error as Error).message ?? error), code: "embedded" };
    if (refused) return restAnswer(400, refused);
    throw error;
  }
}
