/**
 * The small part of the PostgREST API that supabase-js uses in Miradhana,
 * answered from any Postgres that can run a query. This is what lets the app
 * run on its built-in database (PGlite) with no Supabase project, and what the
 * `npm run db:fake` stand-in serves over HTTP. Not a general PostgREST.
 */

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
function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`bad identifier ${name}`);
  return `"${name}"`;
}

const OPERATORS: Record<string, string> = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

/** The `where` clause for PostgREST filters (`col=eq.value`, `in.(a,b)`, `is.null`, ...). Equality compares as text; ranges on the column's own type. */
export function whereClause(params: [string, string][], args: unknown[]): string {
  const parts: string[] = [];
  for (const [column, filter] of params) {
    if (RESERVED.has(column)) continue;
    const match = filter.match(/^(eq|neq|lt|lte|gt|gte|in|is)\.(.*)$/s);
    if (!match) continue;
    const [, operator, raw] = match;
    if (operator === "is") parts.push(`${quoteIdent(column)} is ${raw === "null" ? "null" : raw === "true" ? "true" : "false"}`);
    else if (operator === "in") {
      const items = raw.replace(/^\(|\)$/g, "").split(",").map((part) => part.replace(/^"|"$/g, ""));
      parts.push(`${quoteIdent(column)}::text in (${items.map((item) => (args.push(item), `$${args.length}`)).join(", ")})`);
    } else if (operator === "eq" || operator === "neq") {
      args.push(raw);
      parts.push(`${quoteIdent(column)}::text ${OPERATORS[operator]} $${args.length}`);
    } else {
      args.push(raw);
      parts.push(`${quoteIdent(column)} ${OPERATORS[operator]} $${args.length}`);
    }
  }
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

/** The column list of a `select=` parameter (plain columns only). */
function selectList(select: string | null): string {
  if (!select || select === "*") return "*";
  return select
    .split(",")
    .map((part) => quoteIdent(part.trim()))
    .join(", ");
}

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * Answers one PostgREST request (`/rest/v1/<table>` or `/rest/v1/rpc/<fn>`)
 * against the database: select with filters, order, limit and offset; insert
 * with upsert or ignore on conflict; update; delete; and function calls.
 * Errors come back as 400 with the database's message, like PostgREST.
 */
export async function handleRest(database: SqlRunner, schema: RestSchema, request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const body = request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
    const match = url.pathname.match(/\/rest\/v1\/(rpc\/)?([a-z_0-9]+)$/i);
    if (!match) return json(404, { message: "not found" });
    const [, isRpc, name] = match;
    const params = [...url.searchParams.entries()];
    const single = (request.headers.get("accept") ?? "").includes("vnd.pgrst.object");
    const prefer = request.headers.get("prefer") ?? "";
    const encode = (column: string, value: unknown) => (value === undefined ? null : schema.jsonColumns.has(`${name}.${column}`) ? JSON.stringify(value) : value !== null && typeof value === "object" ? JSON.stringify(value) : value);
    const rowsAnswer = (rows: Record<string, unknown>[]) => {
      if (single) {
        if (rows.length > 1) return json(406, { message: "multiple rows" });
        if (!rows.length) return json(406, { code: "PGRST116", message: "no rows" });
        return json(200, rows[0]);
      }
      return json(200, rows);
    };

    if (isRpc) {
      const args = (body ? JSON.parse(body) : {}) as Record<string, unknown>;
      const keys = Object.keys(args);
      const result = await database.query(
        `select ${quoteIdent(name)}(${keys.map((key, index) => `${quoteIdent(key)} => $${index + 1}`).join(", ")}) as v`,
        keys.map((key) => (typeof args[key] === "object" && args[key] !== null ? JSON.stringify(args[key]) : args[key])),
      );
      return json(200, result.rows[0]?.v ?? null);
    }

    const table = quoteIdent(name);
    if (request.method === "GET" || request.method === "HEAD") {
      const args: unknown[] = [];
      let sql = `select ${selectList(url.searchParams.get("select"))} from ${table}${whereClause(params, args)}`;
      const order = url.searchParams.get("order");
      if (order)
        sql += ` order by ${order
          .split(",")
          .map((part) => {
            const [column, direction] = part.split(".");
            return `${quoteIdent(column)} ${direction === "desc" ? "desc" : "asc"}`;
          })
          .join(", ")}`;
      if (url.searchParams.get("limit")) sql += ` limit ${Number(url.searchParams.get("limit"))}`;
      if (url.searchParams.get("offset")) sql += ` offset ${Number(url.searchParams.get("offset"))}`;
      return rowsAnswer((await database.query(sql, args)).rows);
    }
    if (request.method === "POST") {
      const rows = ([] as Record<string, unknown>[]).concat(JSON.parse(body || "[]"));
      if (!rows.length) return json(201, []);
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      const args: unknown[] = [];
      const values = rows.map((row) => `(${columns.map((column) => (args.push(encode(column, row[column])), `$${args.length}`)).join(", ")})`).join(", ");
      let sql = `insert into ${table} (${columns.map(quoteIdent).join(", ")}) values ${values}`;
      const conflict = url.searchParams.get("on_conflict");
      if (prefer.includes("merge-duplicates") && conflict) {
        const keys = conflict.split(",");
        const updates = columns.filter((column) => !keys.includes(column)).map((column) => `${quoteIdent(column)} = excluded.${quoteIdent(column)}`);
        sql += ` on conflict (${keys.map(quoteIdent).join(", ")}) do update set ${updates.join(", ") || `${quoteIdent(columns[0])} = excluded.${quoteIdent(columns[0])}`}`;
      } else if (prefer.includes("ignore-duplicates")) sql += " on conflict do nothing";
      sql += " returning *";
      const result = await database.query(sql, args);
      return prefer.includes("return=representation") ? rowsAnswer(result.rows) : json(201);
    }
    if (request.method === "PATCH") {
      const patch = JSON.parse(body || "{}") as Record<string, unknown>;
      const columns = Object.keys(patch);
      const args: unknown[] = columns.map((column) => encode(column, patch[column]));
      const sql = `update ${table} set ${columns.map((column, index) => `${quoteIdent(column)} = $${index + 1}`).join(", ")}${whereClause(params, args)} returning *`;
      const result = await database.query(sql, args);
      return prefer.includes("return=representation") ? rowsAnswer(result.rows) : json(204);
    }
    if (request.method === "DELETE") {
      const args: unknown[] = [];
      const result = await database.query(`delete from ${table}${whereClause(params, args)} returning *`, args);
      return prefer.includes("return=representation") ? rowsAnswer(result.rows) : json(204);
    }
    return json(405, { message: "method not allowed" });
  } catch (error) {
    return json(400, { message: String((error as Error)?.message ?? error), code: "embedded" });
  }
}
