/**
 * Answers the requests supabase-js makes (src/lib/restCall.ts) from MySQL or
 * MariaDB, with the same results as src/lib/postgrest.ts gives on Postgres.
 * What Postgres does in one statement or in functions happens here inside one
 * transaction: returning changed rows, saving a snapshot, and keeping the
 * history of synced settings.
 */
import { randomUUID } from "node:crypto";
import { parseRestCall, plainName, restAnswer, rowsAnswer, type RestCall, type RestFilter } from "./restCall";
import { snapshotWrites, type SavedHoldingRow, type SavedSipRow, type SnapshotPayload } from "./snapshotWrites";

type RowValues = Record<string, unknown>;

/** Runs one statement; rows for a select, nothing for a change. */
export interface MysqlRunner {
  query: (sql: string, values?: unknown[]) => Promise<RowValues[]>;
}

/** A database that can also run several statements together, all or nothing. */
export interface MysqlDatabase extends MysqlRunner {
  transaction: <Result>(work: (runner: MysqlRunner) => Promise<Result>) => Promise<Result>;
}

/** How a column's values travel between JavaScript and the database. */
type ColumnKind = "json" | "boolean" | "time" | "date" | "number" | "text";

/** Every column's kind and whether it may be empty, by `table.column`. */
export type MysqlSchema = Map<string, { kind: ColumnKind; nullable: boolean }>;

/** Reads the columns of the connected database. */
export async function readMysqlSchema(database: MysqlRunner): Promise<MysqlSchema> {
  const columns = await database.query(
    "select table_name as table_name, column_name as column_name, data_type as data_type, column_type as column_type, is_nullable as is_nullable, column_comment as column_comment from information_schema.columns where table_schema = database()",
  );
  const kindOf = (column: RowValues): ColumnKind => {
    if (column.column_comment === "json") return "json";
    if (column.column_type === "tinyint(1)") return "boolean";
    const type = String(column.data_type);
    return type === "datetime" ? "time" : type === "date" ? "date" : ["decimal", "int", "bigint"].includes(type) ? "number" : "text";
  };
  return new Map(columns.map((column) => [`${column.table_name}.${column.column_name}`, { kind: kindOf(column), nullable: column.is_nullable === "YES" }]));
}

const quoteName = (name: string) => `\`${plainName(name)}\``;

/** A value as the database takes it. Times are kept in UTC; numbers go as text, so none is rounded on the way. */
function toDatabase(kind: ColumnKind, value: unknown): string | number | null {
  if (value === undefined || value === null) return null;
  switch (kind) {
    case "json":
      return JSON.stringify(value);
    case "boolean":
      return value === true || value === "true" || value === 1 ? 1 : 0;
    case "time":
      return new Date(value as string).toISOString().replace("T", " ").replace("Z", "");
    case "date":
      return String(value).slice(0, 10);
    default:
      return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
}

/** A value from the database as PostgREST would answer it. */
function fromDatabase(kind: ColumnKind, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (kind === "json") return typeof value === "string" ? JSON.parse(value) : value;
  if (kind === "boolean") return Boolean(value);
  if (kind === "number") return Number(value);
  return value;
}

const OPERATORS: Record<string, string> = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };

/** JSON text that is the same whatever the order of the keys, to tell whether a setting really changed. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, part: unknown) => (part && typeof part === "object" && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([first], [second]) => (first < second ? -1 : 1))) : part));

/** The statements one table needs, with its values converted both ways. */
class TableAccess {
  constructor(
    private readonly runner: MysqlRunner,
    private readonly schema: MysqlSchema,
    private readonly table: string,
  ) {}

  private kind = (column: string) => this.schema.get(`${this.table}.${column}`)?.kind ?? "text";

  private where(filters: RestFilter[], values: unknown[]): string {
    const parts = filters.map(({ column, operator, value, values: several }) => {
      const kind = this.kind(column);
      if (operator === "is") return `${quoteName(column)} is ${value === "null" ? "null" : value === "true" ? "true" : "false"}`;
      if (operator === "in") return `${quoteName(column)} in (${several.map((item) => (values.push(toDatabase(kind, item)), "?")).join(", ")})`;
      values.push(toDatabase(kind, value));
      return `${quoteName(column)} ${OPERATORS[operator]} ?`;
    });
    return parts.length ? ` where ${parts.join(" and ")}` : "";
  }

  async select(call: Pick<RestCall, "filters"> & Partial<Pick<RestCall, "columns" | "order" | "limit" | "offset">>, lock = false): Promise<RowValues[]> {
    const values: unknown[] = [];
    let sql = `select ${call.columns?.map(quoteName).join(", ") || "*"} from ${quoteName(this.table)}${this.where(call.filters, values)}`;
    // Postgres puts empty values last going up and first going down; MySQL does the opposite.
    const order = (call.order ?? []).flatMap(({ column, descending }) => {
      const direction = descending ? "desc" : "asc";
      const nullable = this.schema.get(`${this.table}.${column}`)?.nullable;
      return [...(nullable ? [`${quoteName(column)} is null ${direction}`] : []), `${quoteName(column)} ${direction}`];
    });
    if (order.length) sql += ` order by ${order.join(", ")}`;
    if (call.limit != null || call.offset != null) sql += ` limit ${call.limit ?? Number.MAX_SAFE_INTEGER} offset ${call.offset ?? 0}`;
    const rows = await this.runner.query(lock ? `${sql} for update` : sql, values);
    return rows.map((row) => Object.fromEntries(Object.entries(row).map(([column, value]) => [column, fromDatabase(this.kind(column), value)])));
  }

  /** Inserts rows; `updateKeys` replaces the ones already there instead of failing. */
  async insert(rows: RowValues[], updateKeys: string[] | null = null) {
    if (!rows.length) return;
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const values = rows.flatMap((row) => columns.map((column) => toDatabase(this.kind(column), row[column])));
    let sql = `insert into ${quoteName(this.table)} (${columns.map(quoteName).join(", ")}) values ${rows.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ")}`;
    if (updateKeys) {
      const updates = columns.filter((column) => !updateKeys.includes(column));
      sql += ` on duplicate key update ${(updates.length ? updates : [columns[0]]).map((column) => `${quoteName(column)} = values(${quoteName(column)})`).join(", ")}`;
    }
    await this.runner.query(sql, values);
  }

  async update(change: RowValues, filters: RestFilter[]) {
    const columns = Object.keys(change);
    const values: unknown[] = columns.map((column) => toDatabase(this.kind(column), change[column]));
    await this.runner.query(`update ${quoteName(this.table)} set ${columns.map((column) => `${quoteName(column)} = ?`).join(", ")}${this.where(filters, values)}`, values);
  }

  async remove(filters: RestFilter[]) {
    const values: unknown[] = [];
    await this.runner.query(`delete from ${quoteName(this.table)}${this.where(filters, values)}`, values);
  }

  /** What identifies a row by these columns, whichever side its values came from. */
  keyOf = (row: RowValues, columns: string[]) => JSON.stringify(columns.map((column) => toDatabase(this.kind(column), row[column])));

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
  // Postgres keeps this history with a trigger; many hosted MySQL servers don't let you create one.
  const before = call.name === "app_state" ? await target.matching(call.rows, keys) : null;
  await target.insert(call.rows, keys);
  if (before) {
    const changed = call.rows.filter((row) => !before.has(target.keyOf(row, keys)) || canonical(before.get(target.keyOf(row, keys))!.value) !== canonical(row.value));
    await table("app_state_history").insert(changed.map((row) => ({ user_id: row.user_id, key: row.key, value: row.value, changed_at: row.updated_at ?? new Date().toISOString() })));
  }
  return call.rows;
}

/** MySQL's errors in the words the rest of the app knows from Postgres. */
function restError(error: unknown): { message: string; code: string } {
  const { code, message } = error as { code?: string; message?: string };
  if (code === "ER_NO_SUCH_TABLE") return { message: `relation "${message?.match(/\.(\w+)'/)?.[1] ?? "table"}" does not exist`, code: "42P01" };
  if (code === "ER_BAD_FIELD_ERROR") return { message: "column does not exist", code: "42703" };
  if (code === "ER_DUP_ENTRY") return { message: "duplicate key value violates unique constraint", code: "23505" };
  return { message: String(message ?? error), code: code ?? "embedded" };
}

/** Whether the database refused the query itself, so its answer is worth passing on, rather than the connection failing. */
function aboutTheQuery(error: unknown): boolean {
  const { code, sqlState, fatal } = error as { code?: string; sqlState?: string; fatal?: boolean };
  if (!code) return true;
  return Boolean(sqlState) && !fatal && !/ACCESS_DENIED|LOCK_DEADLOCK|LOCK_WAIT_TIMEOUT/.test(code);
}

/** Answers one request. A query the database refuses is a 400, as from PostgREST; a lost connection is thrown. */
export async function handleMysqlRest(database: MysqlDatabase, schema: MysqlSchema, request: Request): Promise<Response> {
  try {
    const call = await parseRestCall(request);
    if (!call) return restAnswer(404, { message: "not found" });
    if (call.method === "GET") return rowsAnswer(call, await new TableAccess(database, schema, call.name).select(call));
    if (call.method === "POST" && !call.rows.length) return restAnswer(201, []);
    if (call.method === "RPC" && call.name !== "ingest_snapshot") return restAnswer(404, { message: "function does not exist", code: "PGRST202" });
    return await database.transaction(async (runner) => {
      const table = (name: string) => new TableAccess(runner, schema, name);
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
    if (aboutTheQuery(error)) return restAnswer(400, restError(error));
    throw error;
  }
}
