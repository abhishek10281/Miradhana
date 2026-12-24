/**
 * The small part of the PostgREST API that supabase-js uses in Miradhana, taken
 * apart into one plain call, and the answers it expects. How a call becomes SQL
 * depends on the database: src/lib/postgrest.ts (Postgres) and
 * src/lib/tableRest.ts (MySQL, MariaDB and SQLite). Not a general PostgREST.
 */

type RowValues = Record<string, unknown>;

/** A condition on one column. `in` has several values; `is` has null, true or false. */
export interface RestFilter {
  column: string;
  operator: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "is";
  value: string;
  values: string[];
}

/** One request to a table or function. */
export interface RestCall {
  method: "GET" | "POST" | "PATCH" | "DELETE" | "RPC";
  /** the table, or the function for `RPC` */
  name: string;
  /** columns asked for; empty for all */
  columns: string[];
  filters: RestFilter[];
  order: { column: string; descending: boolean }[];
  limit: number | null;
  offset: number | null;
  /** rows to insert */
  rows: RowValues[];
  /** columns to change, or a function's arguments */
  body: RowValues;
  /** what an insert does when a row is already there */
  onConflict: "fail" | "update" | "skip";
  conflictColumns: string[];
  /** whether the changed rows are wanted back */
  wantsRows: boolean;
  /** exactly one row is expected */
  single: boolean;
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

/** The conditions among a request's parameters (`col=eq.value`, `in.(a,b)`, `is.null`, ...). */
export function parseFilters(params: [string, string][]): RestFilter[] {
  const filters: RestFilter[] = [];
  for (const [column, filter] of params) {
    if (RESERVED.has(column)) continue;
    const match = filter.match(/^(eq|neq|lt|lte|gt|gte|in|is)\.(.*)$/s);
    if (!match) continue;
    const [, operator, value] = match;
    const values = operator === "in" ? value.replace(/^\(|\)$/g, "").split(",").map((part) => part.replace(/^"|"$/g, "")) : [value];
    filters.push({ column, operator: operator as RestFilter["operator"], value, values });
  }
  return filters;
}

/** Refuses anything but a plain name, so names can go into SQL. */
export function plainName(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`bad identifier ${name}`);
  return name;
}

const wholeNumber = (text: string | null) => (text ? Number.parseInt(text, 10) || 0 : null);

/** Reads a request (`/rest/v1/<table>` or `/rest/v1/rpc/<function>`), or null when it isn't one Miradhana makes. */
export async function parseRestCall(request: Request): Promise<RestCall | null> {
  const url = new URL(request.url);
  const match = url.pathname.match(/\/rest\/v1\/(rpc\/)?([a-z_0-9]+)$/i);
  if (!match) return null;
  const method = request.method === "HEAD" ? "GET" : request.method;
  if (!["GET", "POST", "PATCH", "DELETE"].includes(method)) return null;
  const text = method === "GET" ? "" : await request.text();
  const body = text ? (JSON.parse(text) as unknown) : null;
  const inserting = method === "POST" && !match[1];
  const prefer = request.headers.get("prefer") ?? "";
  const conflict = url.searchParams.get("on_conflict");
  const select = url.searchParams.get("select");
  return {
    method: match[1] ? "RPC" : (method as RestCall["method"]),
    name: match[2],
    columns: !select || select === "*" ? [] : select.split(",").map((part) => part.trim()),
    filters: parseFilters([...url.searchParams.entries()]),
    order: (url.searchParams.get("order") ?? "")
      .split(",")
      .filter(Boolean)
      .map((part) => {
        const [column, direction] = part.split(".");
        return { column, descending: direction === "desc" };
      }),
    limit: wholeNumber(url.searchParams.get("limit")),
    offset: wholeNumber(url.searchParams.get("offset")),
    rows: inserting ? ([] as RowValues[]).concat((body ?? []) as RowValues[]) : [],
    body: inserting ? {} : ((body ?? {}) as RowValues),
    onConflict: prefer.includes("merge-duplicates") && conflict ? "update" : prefer.includes("ignore-duplicates") ? "skip" : "fail",
    conflictColumns: conflict?.split(",") ?? [],
    wantsRows: prefer.includes("return=representation"),
    single: (request.headers.get("accept") ?? "").includes("vnd.pgrst.object"),
  };
}

/** Answers with JSON, as PostgREST does. */
export const restAnswer = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Answers with rows, or with the one row that was asked for. */
export function rowsAnswer(call: RestCall, rows: RowValues[]): Response {
  if (!call.single) return restAnswer(200, rows);
  if (rows.length > 1) return restAnswer(406, { message: "multiple rows" });
  return rows.length ? restAnswer(200, rows[0]) : restAnswer(406, { code: "PGRST116", message: "no rows" });
}
