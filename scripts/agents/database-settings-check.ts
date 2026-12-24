/**
 * Settings → Database against a real Postgres, MySQL, MariaDB or SQLite: starts the built app with an
 * encryption key and an empty secrets folder, connects a new database through
 * the API as the page does, and checks that data really moves there, that no
 * answer or file shows the password, that a key change can be finished with
 * "Encrypt again", and that Disconnect goes back to the built-in database.
 *
 * Usage: CHECK_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres \
 *          npx tsx scripts/agents/database-settings-check.ts <app port>
 * A mysql:// address checks MySQL or MariaDB the same way, and `sqlite:` a file in a new folder.
 * Needs `npm run build` first and a user that may create databases. It makes
 * its own database and drops it at the end.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mysql from "mysql2/promise";
import postgres from "postgres";
import { mysqlDialect, openMysql } from "../../src/lib/mysqlDb";
import { openPostgres } from "../../src/lib/postgresDb";
import { openSqlite, sqliteDialect } from "../../src/lib/sqliteDb";
import { handleTableRest } from "../../src/lib/tableRest";
import { parseDatabaseUrl } from "../../src/lib/databaseUrl";
import { answersOf, difference, loadExport } from "./database-parity";

const port = process.argv[2] ?? "3290";
const adminUrl = process.env.CHECK_DATABASE_URL;
if (!adminUrl) throw new Error("Set CHECK_DATABASE_URL to a database server this check may create a database in.");
const onSqlite = adminUrl.startsWith("sqlite:");
const onMysql = /^(mysql|mariadb):/.test(adminUrl);
const origin = `http://localhost:${port}`;
const secretsFolder = mkdtempSync(join(tmpdir(), "miradhana-secrets-"));
const sqliteFolder = mkdtempSync(join(tmpdir(), "miradhana-sqlite-"));
process.env.MIRADHANA_SQLITE_DIR = sqliteFolder;
const databaseName = `miradhana_check_${randomBytes(4).toString("hex")}`;
const role = `${databaseName}_user`;
const password = randomBytes(12).toString("hex");
/** One plain connection for the check itself. Values in `text` are the check's own. */
async function openDirect(url: string): Promise<{ query: (text: string) => Promise<Record<string, unknown>[]>; end: () => Promise<void> }> {
  if (onSqlite) {
    const file = openSqlite(`${databaseName}.db`);
    return { query: file.query, end: file.close };
  }
  if (!onMysql) {
    const sql = postgres(url, { max: 1, onnotice: () => {} });
    return { query: async (text) => [...(await sql.unsafe(text))], end: () => sql.end() };
  }
  const parts = new URL(url);
  // This connection stays on the machine or its private network; MySQL wants TLS for the password anyway.
  const connection = await mysql.createConnection({ host: parts.hostname, port: Number(parts.port || 3306), user: parts.username, password: parts.password, database: parts.pathname.slice(1) || undefined, ssl: process.env.CHECK_DATABASE_CA ? { ca: process.env.CHECK_DATABASE_CA, verifyIdentity: true } : undefined, allowPublicKeyRetrieval: true });
  return { query: async (text) => ([] as Record<string, unknown>[]).concat((await connection.query(text))[0] as unknown as Record<string, unknown>[]), end: () => connection.end() };
}

const certificate = process.env.CHECK_DATABASE_CA;
const target = new URL(onSqlite ? `sqlite:${databaseName}.db` : adminUrl);
if (!onSqlite) {
  target.username = role;
  target.password = password;
  target.pathname = `/${databaseName}`;
  target.search = certificate ? "" : "?sslmode=disable";
}
const firstKey = randomBytes(32).toString("base64");
const secondKey = randomBytes(32).toString("base64");

let failures = 0;
const ok = (condition: boolean, message: string) => {
  if (!condition) failures++;
  console.log(condition ? "✓" : "✗", message);
};

let app: ChildProcess | null = null;
const stop = () => {
  if (app?.pid) {
    try {
      process.kill(-app.pid, "SIGKILL"); // a graceful stop would keep answering on open connections
    } catch {
      // already gone
    }
  }
  app = null;
};

/** Starts the app with these settings and waits until it answers. */
async function start(environment: Record<string, string>) {
  stop();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(SUPABASE_|AUTH_|MIRADHANA_|NEXT_PUBLIC_|DATABASE_URL|VERCEL)/.test(name)));
  app = spawn("npx", ["next", "start", "-p", port], { env: { ...clean, MIRADHANA_SECRETS_DIR: secretsFolder, MIRADHANA_SQLITE_DIR: sqliteFolder, MIRADHANA_DATA_SOURCES: "all", ...environment } as unknown as NodeJS.ProcessEnv, detached: true, stdio: "ignore" });
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await fetch(`${origin}/icon.svg`).then(() => true, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("the app didn't start");
}

const seen: string[] = [];
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = { origin }) {
  const response = await fetch(`${origin}${path}`, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  seen.push(text);
  return { status: response.status, body: (text ? JSON.parse(text) : null) as Record<string, never> & { [key: string]: unknown } };
}

async function check() {
  const url = target.toString();
  await start({ MIRADHANA_ENCRYPTION_KEY: firstKey });
  ok((await call("GET", "/api/settings/database")).body.lock === "open", "an open install says its database can't be changed");
  ok((await call("PUT", "/api/settings/database", { url, certificate })).status === 409, "and refuses a change");

  await start({ MIRADHANA_ENCRYPTION_KEY: firstKey, MIRADHANA_ALLOW_OPEN: "true" });
  const before = await call("GET", "/api/settings/database");
  ok(before.body.storage === "memory" && before.body.lock === null, "a private install can change it");
  const exported = (await call("GET", "/api/account/export?format=json")).body.tables as unknown as Record<string, Record<string, unknown>[]>;
  const expected = await answersOf(call);
  ok((await call("PUT", "/api/settings/database", { url, certificate }, { origin: "https://evil.example" })).status === 403, "another site can't");
  if (onSqlite) {
    for (const outside of ["sqlite:../outside.db", "sqlite:/etc/outside.db", "sqlite:..%2Foutside.db"]) ok((await call("POST", "/api/settings/database/test", { url: outside })).status === 400, `a file outside the folder is refused: ${outside}`);
  } else {
    const wrong = await call("POST", "/api/settings/database/test", { url: url.replace(password, "wrongpassword"), certificate });
    ok(wrong.status === 422 && String(wrong.body.error).includes("refused") && !JSON.stringify(wrong.body).includes(role), "a wrong password is explained without details");
    ok((await call("POST", "/api/settings/database/test", { url: `${target.protocol}//a:b@169.254.169.254/x?sslmode=disable` })).status === 422, "the metadata address is refused");
  }
  const tested = await call("POST", "/api/settings/database/test", { url, certificate });
  ok(tested.status === 200 && ((tested.body.report as { pending: string[] }).pending.length >= (onMysql || onSqlite ? 1 : 11)), "a test finds an empty database");
  if (onSqlite) ok(!readdirSync(sqliteFolder).length, "and leaves no file behind");
  const asked = await call("PUT", "/api/settings/database", { url, certificate });
  ok(asked.status === 409 && Boolean(asked.body.needsTables), "connecting asks before it creates tables");
  const connected = await call("PUT", "/api/settings/database", { url, certificate, createTables: true });
  ok(connected.status === 200 && connected.body.storage === "own" && (connected.body.report as { pending: string[] }).pending.length === 0, `connected, tables made (${connected.status} ${connected.body.error ?? ""})`);

  const file = join(secretsFolder, "database.sealed");
  ok(![password, role, databaseName].some((secret) => readFileSync(file, "utf8").includes(secret)), "the saved file shows nothing");
  ok((statSync(file).mode & 0o777) === 0o600 && (statSync(secretsFolder).mode & 0o777) === 0o700, "only the app's user can read it");

  const parsed = parseDatabaseUrl(url, certificate);
  if ("problem" in parsed) throw new Error(parsed.problem);
  const options = { connections: 1, queryTimeout: 20 };
  if (onSqlite) ok((statSync(join(sqliteFolder, `${databaseName}.db`)).mode & 0o777) === 0o600, "and only that user can read the database file");
  if (onMysql || onSqlite) {
    const database = onSqlite ? openSqlite(parsed.settings.database) : openMysql(parsed.settings, [target.hostname], options);
    const dialect = onSqlite ? sqliteDialect : mysqlDialect;
    const schema = await dialect.readSchema(database);
    await loadExport((sent) => handleTableRest(database, schema, dialect, sent), exported);
    await database.close();
  } else {
    const database = openPostgres(parsed.settings, [target.hostname], options);
    await loadExport(database.answer, exported);
    await database.close();
  }
  const actual = await answersOf(call);
  const differing = [...expected].filter(([request, answer]) => actual.get(request) !== answer);
  ok(!differing.length, `the same data gives the same ${expected.size} answers as the built-in database${differing.map(([request, answer]) => `\n    ${request}\n      ${difference(answer, actual.get(request) ?? "nothing")}`).join("")}`);
  const failing = [...expected].filter(([, answer]) => !answer.startsWith("20"));
  ok(!failing.length, `and every one of them worked${failing.map(([request, answer]) => `\n    ${request}: ${answer.slice(0, 200)}`).join("")}`);

  const csv = "type,name,id,category,units,invested,current,sip\nfund,Example Fund,INF000000001,Equity,10,1000,1250.5,500\nstock,EXAMPLE,EXAMPLE,,4,400,480,\n";
  const imported = await call("POST", "/api/portfolio/import", { csv });
  ok(imported.status === 200, `holdings save there (${imported.status} ${imported.body.error ?? ""})`);
  const portfolio = await call("GET", "/api/portfolio");
  ok((portfolio.body.funds as { current: number }[])?.[0]?.current === 1250.5, "and read back as numbers");
  await call("PUT", "/api/state", { hiddenModules: ["tax"] });
  const state = JSON.stringify((await call("GET", "/api/state")).body);
  ok(state.includes('["tax"]'), "JSON settings survive the round trip");
  ok((await call("GET", "/api/finance/history")).status === 200 && (await call("GET", "/api/budget")).status === 200, "history and budget read from it");
  const direct = await openDirect(url);
  const [{ count }] = await direct.query("select count(*) as count from snapshots");
  ok(Number(count) === 1, "the rows are in that database");
  const kinds = await direct.query(onMysql || onSqlite ? "select lower(json_type(value)) as kind from app_state where `key` = 'hiddenModules'" : "select jsonb_typeof(value) as kind from app_state where key = 'hiddenModules'").catch(() => []);
  ok(kinds[0]?.kind === "array", "JSON is stored as JSON, not as text");
  const actions = (await direct.query("select action from audit_log")).map((row) => row.action);
  ok(String(actions).includes("database_connected"), "the change is in the activity log");
  ok((await call("POST", "/api/kite/keys", { apiKey: "examplekey1", apiSecret: "examplesecret1" })).status === 200, "a broker key saves there too");
  await direct.query("insert into broker_connections (user_id, id, broker, method, access_token_enc) values ('you@example.com', 'groww', 'groww', 'mcp-oauth', 'v2.gone.x.y')");


  await start({ MIRADHANA_ENCRYPTION_KEY: secondKey, MIRADHANA_ENCRYPTION_KEY_PREVIOUS: firstKey, MIRADHANA_ALLOW_OPEN: "true" });
  const rotated = await call("GET", "/api/settings/encryption");
  const counts = rotated.body.counts as { outdated: number; unreadable: number };
  ok(counts?.outdated === 2 && counts?.unreadable === 1, `after a key change the old secrets are counted (${JSON.stringify(counts)})`);
  const again = await call("POST", "/api/settings/encryption");
  ok((again.body.counts as { outdated: number })?.outdated === 0, "Encrypt again leaves none on the old key");
  const [{ reopened }] = await direct.query("select api_secret_enc not like '%examplesecret%' as reopened from kite_connections");
  ok(Boolean(reopened), "and broker keys are never stored readable");

  await start({ MIRADHANA_ENCRYPTION_KEY: secondKey, MIRADHANA_ALLOW_OPEN: "true" });
  ok((await call("GET", "/api/settings/database")).body.problem === null, "the new key alone opens the connection");
  await start({ MIRADHANA_ENCRYPTION_KEY: secondKey });
  ok((await fetch(`${origin}/api/me`)).status === 503, "without sign-in or the private-network switch, the connected database is locked");
  await start({ MIRADHANA_ENCRYPTION_KEY: firstKey, MIRADHANA_ALLOW_OPEN: "true" });
  const lost = await call("GET", "/api/settings/database");
  ok(lost.body.storage === "own" && String(lost.body.problem).includes("encryption key"), "with the wrong key it says so instead of showing another database");
  ok((await call("DELETE", "/api/settings/database")).body.storage === "memory", "Disconnect goes back to the built-in database");
  const [{ count: kept }] = await direct.query("select count(*) as count from snapshots");
  ok(Number(kept) === 1, "and leaves the data where it was");
  await direct.end();
  ok(!seen.some((text) => text.includes(password)), "no answer ever contained the password");
}

/** Makes the database, runs the check, and always drops what it made. */
async function main() {
  if (onSqlite) {
    try {
      await check();
    } finally {
      stop();
      for (const folder of [secretsFolder, sqliteFolder]) rmSync(folder, { recursive: true, force: true });
    }
    return finish();
  }
  const admin = await openDirect(adminUrl!);
  try {
    if (onMysql) {
      await admin.query(`create database ${databaseName}`);
      await admin.query(`create user '${role}'@'%' identified by '${password}'`);
      await admin.query(`grant all on ${databaseName}.* to '${role}'@'%'`);
    } else {
      await admin.query(`create role ${role} login createrole password '${password}'`);
      await admin.query(`create database ${databaseName} owner ${role}`);
    }
    await check();
  } finally {
    stop();
    await admin.query(`drop database if exists ${databaseName}${onMysql ? "" : " with (force)"}`);
    await admin.query(onMysql ? `drop user if exists '${role}'@'%'` : `drop role if exists ${role}`).catch(() => undefined);
    await admin.end();
    for (const folder of [secretsFolder, sqliteFolder]) rmSync(folder, { recursive: true, force: true });
  }
  finish();
}

/** Says how it went, and ends with an error when something was wrong. */
function finish() {
  console.log(`database settings: ${failures} problem(s)`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
