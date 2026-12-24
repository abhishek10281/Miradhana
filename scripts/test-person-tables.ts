/** Every table must be placed on purpose: in the install's own database, or in each person's (src/lib/personTables.ts). */
import { readMigrations } from "../src/lib/migrationFiles";
import { tablesCreatedBy } from "../src/lib/migrations";
import { SERVICE_TABLES, isServiceRequest } from "../src/lib/personTables";

let failed = 0;
const ok = (condition: boolean, label: string) => {
  console.log(`${condition ? "ok  " : "FAIL"} ${label}`);
  if (!condition) failed++;
};

/** Tables with someone's money, plans, settings or broker access. A new table goes here or in SERVICE_TABLES. */
const PERSONAL = ["kite_connections", "snapshots", "holding_snapshots", "investments", "sips", "sip_events", "app_state", "app_state_history", "kite_mcp_connections", "mf_orders", "budget_items", "budget_item_amounts", "budget_extras", "budget_months", "budget_transactions", "budget_rules", "budget_salary", "stock_trades", "mf_plans", "mf_plan_transactions", "broker_connections"];

const tables = [...new Set(readMigrations("sqlite").flatMap((file) => tablesCreatedBy(file.sql).map((created) => created.table)))].sort();
ok(tables.length > 20 && tables.join() === [...PERSONAL, ...SERVICE_TABLES].sort().join(), `every table is placed (${tables.filter((table) => !PERSONAL.includes(table) && !SERVICE_TABLES.includes(table)).join() || "none missing"})`);
ok(SERVICE_TABLES.every((table) => isServiceRequest(`http://embedded.miradhana.local/rest/v1/${table}?select=*`)), "isServiceRequest: the service's tables");
ok(PERSONAL.every((table) => !isServiceRequest(`http://embedded.miradhana.local/rest/v1/${table}`)), "isServiceRequest: never someone's own");
ok(!isServiceRequest("http://x/rest/v1/rpc/ingest_snapshot") && !isServiceRequest("http://x/rest/v1/snapshots?select=members") && !isServiceRequest("http://x/rest/v1/snapshots/members"), "isServiceRequest: functions and lookalikes count as someone's own");
process.exit(failed ? 1 : 0);
