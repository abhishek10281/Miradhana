/* Unit tests for the platform helpers: migrations, setup check, account export and deletion, audit log, error reports, owner-only paths. */
import { readMigrations } from "../src/lib/migrationFiles";
import { changedSinceApplied, checksumOf, describeDatabaseUrl, filesToMark, migrationOrder, migrationStates, needsSupabaseRoles, parseMigrateArgs, pendingMigrations, tablesCreatedBy, userTables } from "../src/lib/migrations";
import { environmentChecks, googleChecks, kiteChecks, migrationChecks, summarize } from "../src/lib/setupCheck";
import { HISTORY_COLUMNS, HOLDING_COLUMNS, confirmationMatches, csvCell, deletionBlockedReason, exportFileName, exportFormat, toCsv, withoutSecrets } from "../src/lib/account";
import { AUDIT_ACTIONS, auditLimit, cleanAuditDetail, describeAudit, isAuditAction } from "../src/lib/audit";
import { cleanClientReport, createRateLimiter, scrubErrorText, scrubPath, serverReport } from "../src/lib/errorReports";
import { isOwnerOnlyPath } from "../src/lib/ownerOnly";
import { takeFromWindow } from "../src/lib/rateLimit";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

// --- migrations
ok(migrationOrder(["0010_later.sql", "README.md", "0002_b.sql", "0001_a.sql", "0003-bad.sql"]).join(",") === "0001_a.sql,0002_b.sql,0010_later.sql", "migrationOrder: numeric order, non-migrations dropped");
const sample = [
  { name: "0002_b.sql", sql: "create table if not exists second_table (user_id text, value int);" },
  { name: "0001_a.sql", sql: "-- create table commented_out (user_id text);\ncreate table first_table (id int primary key, check (id > 0));" },
];
ok(pendingMigrations(sample, ["0001_a.sql"]).map((file) => file.name).join() === "0002_b.sql", "pendingMigrations: skips recorded files");
ok(pendingMigrations(sample, []).map((file) => file.name).join() === "0001_a.sql,0002_b.sql", "pendingMigrations: everything, in order, on a new database");
ok(checksumOf("select 1;") === checksumOf("select 1;") && checksumOf("select 1;") !== checksumOf("select 2;"), "checksumOf: stable and content-sensitive");
ok(changedSinceApplied(sample, [{ filename: "0001_a.sql", checksum: "stale" }, { filename: "0002_b.sql", checksum: null }]).join() === "0001_a.sql", "changedSinceApplied: flags edited files, skips hand-marked ones");
ok(JSON.stringify(tablesCreatedBy(sample[1].sql)) === JSON.stringify([{ table: "first_table", columns: ["id"] }]), "tablesCreatedBy: ignores comments and constraints");
ok(tablesCreatedBy("create table t (a numeric(10, 2), b text default 'x,y', c int)")[0].columns.join() === "a,b,c", "tablesCreatedBy: commas inside parentheses don't split columns");
ok(needsSupabaseRoles(["anon"]) && !needsSupabaseRoles(["anon", "authenticated", "service_role"]), "needsSupabaseRoles");
const parsed = parseMigrateArgs(["--dry-run", "--mark-applied=0004"]);
ok(!("error" in parsed) && parsed.dryRun && parsed.markApplied === "0004", "parseMigrateArgs: flags");
ok("error" in parseMigrateArgs(["--mark-applied=4"]) && "error" in parseMigrateArgs(["--force"]), "parseMigrateArgs: rejects bad input");
ok(filesToMark(sample, "0001").map((file) => file.name).join() === "0001_a.sql" && filesToMark(sample, "all").length === 2, "filesToMark: up to a number, or all");
ok(describeDatabaseUrl("postgresql://user:hunter2@db.example.com:5432/postgres") === "db.example.com:5432/postgres", "describeDatabaseUrl: never shows the password");

// --- the real migrations
const real = readMigrations();
ok(real.length >= 5 && real.some((file) => file.name === "0005_platform.sql"), `readMigrations: ${real.length} files including 0005`);
const tables = userTables(real).map((table) => table.table);
for (const expected of ["members", "kite_connections", "kite_mcp_connections", "snapshots", "investments", "sips", "sip_events", "app_state", "app_state_history", "mf_orders"]) ok(tables.includes(expected), `userTables: includes ${expected}`);
ok(!tables.includes("holding_snapshots") && !tables.includes("error_reports") && !tables.includes("kite_mcp_clients"), "userTables: shared tables are left out");
ok(userTables(real).find((table) => table.table === "members")?.userColumn === "email", "userTables: members keyed by email");
const states = migrationStates(real, ["0001_finance_history.sql"], ["kite_mcp_clients", "kite_mcp_connections"]);
ok(states[0].state === "recorded" && states[1].state === "present" && states.find((state) => state.name === "0003_mf_orders.sql")?.state === "missing", "migrationStates: recorded / present / missing");
ok(migrationStates(real, [], null).every((state) => state.state === "unknown"), "migrationStates: unknown when tables can't be listed");

// --- setup check
const blank = environmentChecks({});
ok(blank.every((check) => check.status === "info"), "environmentChecks: nothing is required on an empty environment (open mode, built-in database)");
ok(blank.find((check) => check.id === "sign-in")?.detail.includes("open mode") === true, "environmentChecks: open mode explained");
ok(environmentChecks({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" }).find((check) => check.id === "sign-in")?.status === "missing", "environmentChecks: a hosted database without sign-in is flagged");
/** The Supabase line of the setup check for a given key. */
const supabaseCheck = (key: string) => environmentChecks({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: key }).find((check) => check.id === "SUPABASE_URL");
/** A made-up Supabase key in the older format, for a database role. */
const olderKey = (role: string) => `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;
ok(["sb_publishable_example", " sb_publishable_example", olderKey("anon")].every((key) => supabaseCheck(key)?.status === "missing" && supabaseCheck(key)?.detail.includes("publishable") === true), "environmentChecks: a browser key in place of the secret one is flagged");
ok(["sb_secret_example", olderKey("service_role"), "own-postgrest-key"].every((key) => supabaseCheck(key)?.status === "ok"), "environmentChecks: a secret or service_role key is accepted");
ok(environmentChecks({ AUTH_GOOGLE_ID: "x" }).filter((check) => check.status === "missing").map((check) => check.id).join() === "AUTH_SECRET,AUTH_GOOGLE_SECRET,MIRADHANA_OWNER_EMAILS", "environmentChecks: half-configured sign-in lists what's left");
ok(environmentChecks({ MIRADHANA_MODULES: "plan,goals" }).find((check) => check.id === "MIRADHANA_MODULES")?.status === "warn" && environmentChecks({ MIRADHANA_DATA_SOURCES: "kite,bank" }).find((check) => check.id === "MIRADHANA_DATA_SOURCES")?.status === "warn", "environmentChecks: unknown modules and data sources warn");
const secretValue = "s3cret-value-that-must-not-appear-anywhere-1234567890";
const full = environmentChecks({ AUTH_SECRET: secretValue, AUTH_GOOGLE_ID: "id.apps.googleusercontent.com", AUTH_GOOGLE_SECRET: secretValue, MIRADHANA_OWNER_EMAILS: "a@example.com, b@example.com", NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: secretValue, MIRADHANA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), MIRADHANA_MODULES: "plan,tax" });
ok(full.filter((check) => ["AUTH_SECRET", "AUTH_GOOGLE_ID", "MIRADHANA_OWNER_EMAILS", "SUPABASE_URL", "MIRADHANA_ENCRYPTION_KEY", "MIRADHANA_MODULES"].includes(check.id)).every((check) => check.status === "ok"), "environmentChecks: all ok when set");
ok(!JSON.stringify(full).includes(secretValue) && !JSON.stringify(full).includes("a@example.com"), "environmentChecks: never echoes values");
ok(full.find((check) => check.id === "MIRADHANA_OWNER_EMAILS")?.detail === "2 owners.", "environmentChecks: owner count");
ok(environmentChecks({ AUTH_SECRET: "short" }).find((check) => check.id === "AUTH_SECRET")?.status === "warn", "environmentChecks: short AUTH_SECRET warns");
ok(environmentChecks({ MIRADHANA_ENCRYPTION_KEY: "not-a-key" }).find((check) => check.id === "MIRADHANA_ENCRYPTION_KEY")?.status === "missing", "environmentChecks: malformed encryption key");
ok(googleChecks({}, "https://miradhana.example.com").find((check) => check.id === "google-redirect")?.detail === "https://miradhana.example.com/api/auth/callback/google", "googleChecks: redirect URI for this deployment");
ok(googleChecks({ AUTH_GOOGLE_ID: "1234", AUTH_GOOGLE_SECRET: "x" }, "https://a.example").some((check) => check.id === "google-client-shape"), "googleChecks: odd client ID warns");
ok(kiteChecks({}, "https://a.example", false).find((check) => check.id === "kite-encryption")?.status === "missing" && kiteChecks({ KITE_MCP_URL: "http://x" }, "https://a.example", true)[0].status === "warn", "kiteChecks");
ok(migrationChecks([{ name: "0001_a.sql", state: "missing" }], true)[0].status === "missing" && migrationChecks([{ name: "0001_a.sql", state: "present" }], false)[0].status === "ok", "migrationChecks");
ok(JSON.stringify(summarize(blank)).includes('"missing":'), "summarize");

// --- account export and deletion
ok(csvCell("plain") === "plain" && csvCell('say "hi", ok') === '"say ""hi"", ok"' && csvCell(null) === "" && csvCell(-500) === "-500", "csvCell: quoting and numbers");
ok(csvCell("=HYPERLINK(1)") === "'=HYPERLINK(1)" && csvCell("+91") === "'+91" && csvCell("@sum") === "'@sum", "csvCell: formulas defused");
const holdingsCsv = toCsv([{ taken_at: "2026-12-05", kind: "mf", instrument_id: "INF1", name: "Fund, Direct", category: "Equity", units: 10, invested: 1000, current: 1100.5, broker: "groww" }], HOLDING_COLUMNS);
ok(holdingsCsv === 'snapshot_taken_at,kind,instrument_id,name,category,units,invested,current_value,gain,broker\r\n2026-12-05,fund,INF1,"Fund, Direct",Equity,10,1000,1100.5,100.5,groww\r\n', "toCsv: holdings with the broker");
ok(toCsv([{ at: "2026-12-05", kind: "stock", instrument_id: "ITC", name: "ITC", type: "withdraw", amount: -430, units_delta: null }], HISTORY_COLUMNS).endsWith("2026-12-05,stock,ITC,ITC,withdraw,-430,\r\n"), "toCsv: history with negative amount and empty units");
ok(exportFormat(null) === "json" && exportFormat("holdings") === "holdings" && exportFormat("xml") === null, "exportFormat");
ok(exportFileName("history", new Date("2026-12-15T10:00:00Z")) === "miradhana-history-2026-12-15.csv" && exportFileName("json", new Date("2026-12-15T10:00:00Z")) === "miradhana-export-2026-12-15.json", "exportFileName");
ok(JSON.stringify(withoutSecrets({ user_id: "a", api_key: "k", api_secret_enc: "x", access_token_enc: "y", kite_user_id: "AB" })) === '{"user_id":"a","kite_user_id":"AB"}', "withoutSecrets: drops keys and encrypted columns");
ok(confirmationMatches(" Demo@Example.com ", "demo@example.com") && !confirmationMatches("delete", "demo@example.com") && !confirmationMatches(undefined, "demo@example.com"), "confirmationMatches");
ok(deletionBlockedReason("a@example.com", ["a@example.com"]) !== null && deletionBlockedReason("a@example.com", ["a@example.com", "b@example.com"]) === null && deletionBlockedReason("m@example.com", ["a@example.com"]) === null, "deletionBlockedReason: only the last owner is blocked");

// --- audit log
const latestActionCheck = [...real].sort((left, right) => left.name.localeCompare(right.name)).filter((file) => /audit_log_action_check|action text not null check/.test(file.sql)).pop()!;
ok(latestActionCheck.name === "0011_settings_audit.sql" && AUDIT_ACTIONS.every((action) => latestActionCheck.sql.includes(`'${action}'`)), "AUDIT_ACTIONS match the latest check constraint on audit_log (0011)");
ok(describeAudit({ action: "broker_connected", target: "groww", detail: null }) === "Connected Groww" && describeAudit({ action: "broker_connected", target: "angelone", detail: { method: "upload" } }) === "Uploaded holdings from Angel One" && describeAudit({ action: "broker_disconnected", target: "groww", detail: null }) === "Disconnected Groww", "describeAudit: brokers");
ok(isAuditAction("sign_in") && !isAuditAction("drop_table"), "isAuditAction");
ok(JSON.stringify(cleanAuditDetail({ format: "json", rows: 12, accessToken: "x", note: "a".repeat(100), blob: "abcdefghijklmnopqrstuvwxyz0123456789ABCD" })) === '{"format":"json","rows":12}', "cleanAuditDetail: drops secrets, long and token-like values");
ok(describeAudit({ action: "kite_connected", target: "mcp", detail: null }) === "Connected Kite (quick connect)" && describeAudit({ action: "data_exported", target: null, detail: { format: "holdings" } }) === "Exported data (holdings)", "describeAudit");
ok(auditLimit(null) === 100 && auditLimit("5") === 5 && auditLimit("9999") === 500 && auditLimit("-1") === 100, "auditLimit");

// --- error reports
const scrubbed = scrubErrorText("Failed for demo.user+x@example.com at https://site.example/api/x?token=abc paying 1,25,000.50 with eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl and ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
ok(!scrubbed.includes("example.com at") && scrubbed.includes("[email]") && !scrubbed.includes("token=abc") && scrubbed.includes("[number]") && !scrubbed.includes("eyJ") && !scrubbed.includes("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"), `scrubErrorText: ${scrubbed}`);
ok(scrubErrorText("word ".repeat(200)).length === 500 && scrubErrorText("Cannot read properties of undefined (reading 'map')") === "Cannot read properties of undefined (reading 'map')", "scrubErrorText: keeps ordinary messages, trims long ones");
ok(scrubPath("/finance?tab=funds#x") === "/finance" && scrubPath("/api/members/a%40b.com") === "/api/members/[email]" && scrubPath("https://evil") === null && scrubPath("/api/x/123456") === "/api/x/[id]", "scrubPath");
ok(cleanClientReport({ kind: "window", message: "Boom for a@b.co", path: "/goals?id=1", digest: "123abc" })?.message === "Boom for [email]" && cleanClientReport({ kind: "route", message: "x" }) === null && cleanClientReport({ kind: "window" }) === null, "cleanClientReport");
const fromServer = serverReport(Object.assign(new Error("db down for owner@example.com"), { digest: "999" }), "/api/portfolio?x=1");
ok(fromServer.source === "server" && fromServer.message === "Error: db down for [email]" && fromServer.path === "/api/portfolio" && fromServer.digest === "999", "serverReport");
const allow = createRateLimiter(2, 1000);
ok(allow("k", 0) && allow("k", 10) && !allow("k", 20) && allow("other", 20) && allow("k", 1000), "createRateLimiter: per key, resets each window");

// --- rate limiting for the token routes
{
  const first = takeFromWindow(null, 0, 2, 1000);
  const second = takeFromWindow(first.window, 10, 2, 1000);
  const third = takeFromWindow(second.window, 20, 2, 1000);
  ok(first.allowed && second.allowed && !third.allowed && third.retryAfterSeconds === 1 && takeFromWindow(third.window, 1000, 2, 1000).allowed, "takeFromWindow: a fixed window per key");
}

// --- owner-only paths
ok(isOwnerOnlyPath("/setup") && isOwnerOnlyPath("/api/setup") && isOwnerOnlyPath("/settings/database") && isOwnerOnlyPath("/api/settings/encryption") && !isOwnerOnlyPath("/settings") && !isOwnerOnlyPath("/setupx"), "isOwnerOnlyPath");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
