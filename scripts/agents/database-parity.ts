/**
 * Every database must give the same figures. Loads the demo's rows into a
 * connected database, then reads and changes things through Miradhana's API on
 * both it and the built-in database and compares every answer. Used by
 * scripts/agents/database-settings-check.ts.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Call = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: unknown }>;
type Rows = Record<string, unknown>[];

const thisMonth = new Date().toISOString().slice(0, 7);
const READS = ["/api/portfolio", "/api/state", "/api/finance/history", "/api/finance/returns", "/api/finance/sip-history", "/api/finance/lots", "/api/finance/mf-plans", "/api/finance/insights", "/api/finance/networth", "/api/finance/spending", "/api/finance/scenarios", `/api/budget?month=${thisMonth}`, "/api/stocks/insights", "/api/stocks/trades", "/api/brokers"];

const line = (key: string, amount: number, merchant: string) => ({ key: `bank-${thisMonth}-02-${key}`, account: "bank", date: `${thisMonth}-02`, description: `UPI ${merchant}, "quoted" (बिल) 🧾`, merchant, amount, direction: "out", category: "Food", balance: 100.1, sequence: 1 });
const order = (key: string, amount: number) => ({ order_key: key, transaction_type: "BUY", amount, units: amount / 80, nav: 80, fund_id: "INF000000009", fund: "Example Fund", traded_on: "2026-05-04" });

/** Changes that use every kind of write: new rows, repeats that are skipped or replaced, corrections and removals. */
const WRITES: [string, string, unknown?][] = [
  ["PUT", "/api/state", { hiddenModules: ["tax"], assets: [] }],
  ["PUT", "/api/state", { hiddenModules: [] }],
  ["POST", "/api/budget/transactions", { transactions: [line("check1", 120.35, "Example Cafe"), line("check2", 80, "example cafe"), line("check2", 80, "example cafe")] }],
  ["POST", "/api/budget/transactions", { transactions: [line("check1", 120.35, "Example Cafe"), line("check3", 0.1, "Example Cafe")] }],
  ["PATCH", "/api/budget/transactions", { key: `bank-${thisMonth}-02-check1`, category: "Shopping", remember: true }],
  ["DELETE", `/api/budget/transactions?key=bank-${thisMonth}-02-check3`],
  ["PUT", "/api/budget/salary", { amount: 123456.78, creditDay: 1 }],
  ["PUT", "/api/budget/month", { month: thisMonth, openingBalance: 1000.5, paid: { id: "rent", paid: true } }],
  ["POST", "/api/budget/items", { name: "Check item", amount: 499.99, category: "Food", dueDay: 5 }],
  ["POST", "/api/finance/sip-history/import", { orders: [order("check-a", 100), order("CHECK-A", 200.25)] }],
  ["POST", "/api/finance/sip-history/import", { orders: [order("check-a", 999)] }],
  ["POST", "/api/finance/mf-plans", { id: "check-plan", kind: "swp", from_fund_id: "INF000000009", from_fund: "Example Fund", amount: 5000, day_of_month: 7, starts_on: "2026-12-07" }],
  ["POST", "/api/finance/mf-plans", { id: "check-plan", kind: "swp", from_fund_id: "INF000000009", from_fund: "Example Fund", amount: 5000, day_of_month: 7, starts_on: "2026-12-07", status: "paused" }],
  ["POST", "/api/finance/plan-transactions", { source: "manual", transactions: [{ date: "2026-12-07", fund: "Example Fund", type: "Redemption", amount: 5000, order_id: "check-order" }] }],
  ["DELETE", "/api/finance/plan-transactions?order_id=check-order&kind=redemption"],
  ["DELETE", "/api/finance/mf-plans?id=check-plan"],
];

/** Made up, or about the moment of asking: `xirr` moves with the clock, and what it is worked out from is compared. */
const VARYING = new Set(["id", "snapshot_id", "updated_at", "updatedAt", "created_at", "xirr"]);

/**
 * Answers without what differs by nature. Lists are compared whatever their
 * order, because rows of the same date have none; dates come back with or
 * without midnight, and the app takes both. Numbers are compared to 12 digits:
 * MySQL's JSON may change the 17th.
 */
function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable).sort((first, second) => (JSON.stringify(first) < JSON.stringify(second) ? -1 : 1));
  if (typeof value === "string") return value.replace(/^(\d{4}-\d{2}-\d{2})T00:00:00\.000Z$/, "$1");
  if (typeof value === "number") return Number(value.toPrecision(12));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !VARYING.has(key))
      .sort(([first], [second]) => (first < second ? -1 : 1))
      .map(([key, part]) => [key, comparable(part)]),
  );
}

/** The dates of a list, which must come back in the order the database was asked for. */
const datesOf = (body: unknown) => JSON.stringify((((body as { trades?: Rows })?.trades ?? (body as { snapshots?: Rows })?.snapshots ?? []) as Rows).map((row) => String(row.traded_on ?? row.taken_at).slice(0, 10)));

/** Everything one database answers: all reads, then every change, then all reads again. */
export async function answersOf(call: Call): Promise<Map<string, string>> {
  const answers = new Map<string, string>();
  const read = async (when: string) => {
    for (const path of READS) {
      const { status, body } = await call("GET", path);
      answers.set(`${path} ${when}`, `${status} ${JSON.stringify(comparable(body))} ${datesOf(body)}`);
    }
  };
  await read("as loaded");
  for (const [index, [method, path, body]] of WRITES.entries()) {
    const answer = await call(method, path, body);
    answers.set(`${index + 1}. ${method} ${path}`, `${answer.status} ${method === "PUT" && path === "/api/state" ? "" : JSON.stringify(comparable(answer.body))}`);
  }
  await read("after changes");
  return answers;
}

/** Puts exported rows into a database through the same requests the app makes. */
export async function loadExport(answer: (request: Request) => Promise<Response>, tables: Record<string, Rows>) {
  const client: SupabaseClient = createClient("http://check.miradhana.local", "check", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => answer(new Request(input, init)) } });
  const first = ["snapshots", ...Object.keys(tables).filter((table) => table !== "snapshots")];
  for (const table of first) {
    // The database numbers these itself, and secrets were left out of the export.
    if (table === "audit_log" || !tables[table]?.length) continue;
    const numbered = typeof tables[table][0].id === "number";
    const rows = tables[table].map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => !(numbered && column === "id"))));
    const { error } = await client.from(table).insert(rows);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

/** The first place two answers differ, for a readable failure. */
export function difference(expected: string, actual: string): string {
  let position = 0;
  while (position < expected.length && expected[position] === actual[position]) position++;
  const around = (text: string) => text.slice(Math.max(0, position - 60), position + 60);
  return `…${around(expected)}…\n      but got …${around(actual)}…`;
}
