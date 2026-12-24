/**
 * Answers the requests supabase-js makes (src/lib/restCall.ts) from any
 * Postgres that can run a query. This is what lets the app run on its built-in
 * database (PGlite) or your own Postgres with no Supabase project, and what the
 * `npm run db:fake` stand-in serves over HTTP.
 */
import { parseFilters, parseRestCall, plainName, restAnswer, rowsAnswer, type RestFilter } from "./restCall";

/** Something that runs a parameterised SQL query, like PGlite. */
export interface SqlRunner {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
}

/** What a request handler needs to know about the schema: which columns are json/jsonb. */
export interface RestSchema {
  jsonColumns: Set<string>;
}

/** Reads which columns are json/jsonb, so values sent for them are always stored as JSON text. */
export async function readSchema(database: SqlRunner): Promise<RestSchema> {
  const result = await database.query(`select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'public' and data_type in ('json', 'jsonb')`);
  return { jsonColumns: new Set(result.rows.map((row) => String(row.c))) };
}

/** A safely quoted identifier; anything but plain names is refused. */
const quoteIdent = (name: string) => `"${plainName(name)}"`;

const OPERATORS: Record<string, string> = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };

/** The `where` clause for some conditions. Equality compares as text; ranges on the column's own type. */
function whereFilters(filters: RestFilter[], args: unknown[]): string {
  const parts = filters.map(({ column, operator, value, values }) => {
    if (operator === "is") return `${quoteIdent(column)} is ${value === "null" ? "null" : value === "true" ? "true" : "false"}`;
    if (operator === "in") return `${quoteIdent(column)}::text in (${values.map((item) => (args.push(item), `$${args.length}`)).join(", ")})`;
    args.push(value);
    return `${quoteIdent(column)}${operator === "eq" || operator === "neq" ? "::text" : ""} ${OPERATORS[operator]} $${args.length}`;
  });
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

/** The `where` clause for PostgREST filters (`col=eq.value`, `in.(a,b)`, `is.null`, ...). */
export const whereClause = (params: [string, string][], args: unknown[]) => whereFilters(parseFilters(params), args);

/**
 * Answers one request against the database: select with filters, order, limit
 * and offset; insert with upsert or ignore on conflict; update; delete; and
 * function calls. Errors come back as 400 with the database's message, like PostgREST.
 */
export async function handleRest(database: SqlRunner, schema: RestSchema, request: Request): Promise<Response> {
  try {
    const call = await parseRestCall(request);
    if (!call) return restAnswer(404, { message: "not found" });
    const encode = (column: string, value: unknown) => (value === undefined ? null : schema.jsonColumns.has(`${call.name}.${column}`) || (value !== null && typeof value === "object") ? JSON.stringify(value) : value);
    const table = quoteIdent(call.name);
    const args: unknown[] = [];

    if (call.method === "RPC") {
      const keys = Object.keys(call.body);
      const result = await database.query(
        `select ${table}(${keys.map((key, index) => `${quoteIdent(key)} => $${index + 1}`).join(", ")}) as v`,
        keys.map((key) => (typeof call.body[key] === "object" && call.body[key] !== null ? JSON.stringify(call.body[key]) : call.body[key])),
      );
      return restAnswer(200, result.rows[0]?.v ?? null);
    }
    if (call.method === "GET") {
      let sql = `select ${call.columns.map(quoteIdent).join(", ") || "*"} from ${table}${whereFilters(call.filters, args)}`;
      if (call.order.length) sql += ` order by ${call.order.map(({ column, descending }) => `${quoteIdent(column)} ${descending ? "desc" : "asc"}`).join(", ")}`;
      if (call.limit !== null) sql += ` limit ${call.limit}`;
      if (call.offset !== null) sql += ` offset ${call.offset}`;
      return rowsAnswer(call, (await database.query(sql, args)).rows);
    }
    if (call.method === "POST") {
      if (!call.rows.length) return restAnswer(201, []);
      const columns = [...new Set(call.rows.flatMap((row) => Object.keys(row)))];
      const values = call.rows.map((row) => `(${columns.map((column) => (args.push(encode(column, row[column])), `$${args.length}`)).join(", ")})`).join(", ");
      let sql = `insert into ${table} (${columns.map(quoteIdent).join(", ")}) values ${values}`;
      if (call.onConflict === "update") {
        const updates = columns.filter((column) => !call.conflictColumns.includes(column)).map((column) => `${quoteIdent(column)} = excluded.${quoteIdent(column)}`);
        sql += ` on conflict (${call.conflictColumns.map(quoteIdent).join(", ")}) do update set ${updates.join(", ") || `${quoteIdent(columns[0])} = excluded.${quoteIdent(columns[0])}`}`;
      } else if (call.onConflict === "skip") sql += " on conflict do nothing";
      const result = await database.query(`${sql} returning *`, args);
      return call.wantsRows ? rowsAnswer(call, result.rows) : restAnswer(201);
    }
    let sql: string;
    if (call.method === "PATCH") {
      const columns = Object.keys(call.body);
      args.push(...columns.map((column) => encode(column, call.body[column])));
      sql = `update ${table} set ${columns.map((column, index) => `${quoteIdent(column)} = $${index + 1}`).join(", ")}`;
    } else sql = `delete from ${table}`;
    const result = await database.query(`${sql}${whereFilters(call.filters, args)} returning *`, args);
    return call.wantsRows ? rowsAnswer(call, result.rows) : restAnswer(204);
  } catch (error) {
    return restAnswer(400, { message: String((error as Error)?.message ?? error), code: "embedded" });
  }
}
