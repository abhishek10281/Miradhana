/**
 * Settings → Database against a real Postgres: starts the built app with an
 * encryption key and an empty secrets folder, connects a new database through
 * the API as the page does, and checks that data really moves there, that no
 * answer or file shows the password, that a key change can be finished with
 * "Encrypt again", and that Disconnect goes back to the built-in database.
 *
 * Usage: CHECK_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres \
 *          npx tsx scripts/agents/database-settings-check.ts <app port>
 * Needs `npm run build` first and a user that may create databases. It makes
 * its own database and drops it at the end.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";

const port = process.argv[2] ?? "3290";
const adminUrl = process.env.CHECK_DATABASE_URL;
if (!adminUrl) throw new Error("Set CHECK_DATABASE_URL to a Postgres this check may create a database in.");
const origin = `http://localhost:${port}`;
const secretsFolder = mkdtempSync(join(tmpdir(), "miradhana-secrets-"));
const databaseName = `miradhana_check_${randomBytes(4).toString("hex")}`;
const role = `${databaseName}_owner`;
const password = randomBytes(12).toString("hex");
const target = new URL(adminUrl);
target.username = role;
target.password = password;
target.pathname = `/${databaseName}`;
target.search = "?sslmode=disable";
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
  app = spawn("npx", ["next", "start", "-p", port], { env: { ...clean, MIRADHANA_SECRETS_DIR: secretsFolder, MIRADHANA_DATA_SOURCES: "all", ...environment } as unknown as NodeJS.ProcessEnv, detached: true, stdio: "ignore" });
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
  ok((await call("PUT", "/api/settings/database", { url })).status === 409, "and refuses a change");

  await start({ MIRADHANA_ENCRYPTION_KEY: firstKey, MIRADHANA_ALLOW_OPEN: "true" });
  const before = await call("GET", "/api/settings/database");
  ok(before.body.storage === "memory" && before.body.lock === null, "a private install can change it");
  ok((await call("PUT", "/api/settings/database", { url }, { origin: "https://evil.example" })).status === 403, "another site can't");
  const wrong = await call("POST", "/api/settings/database/test", { url: url.replace(password, "wrongpassword") });
  ok(wrong.status === 422 && String(wrong.body.error).includes("refused") && !JSON.stringify(wrong.body).includes(role), "a wrong password is explained without details");
  ok((await call("POST", "/api/settings/database/test", { url: "postgresql://a:b@169.254.169.254/x" })).status === 422, "the metadata address is refused");
  const tested = await call("POST", "/api/settings/database/test", { url });
  ok(tested.status === 200 && ((tested.body.report as { pending: string[] }).pending.length >= 11), "a test finds an empty database");
  const asked = await call("PUT", "/api/settings/database", { url });
  ok(asked.status === 409 && Boolean(asked.body.needsTables), "connecting asks before it creates tables");
  const connected = await call("PUT", "/api/settings/database", { url, createTables: true });
  ok(connected.status === 200 && connected.body.storage === "postgres" && (connected.body.report as { pending: string[] }).pending.length === 0, `connected, tables made (${connected.status} ${connected.body.error ?? ""})`);

  const file = join(secretsFolder, "database.sealed");
  ok(!readFileSync(file, "utf8").includes(password) && !readFileSync(file, "utf8").includes(role), "the saved file shows nothing");
  ok((statSync(file).mode & 0o777) === 0o600 && (statSync(secretsFolder).mode & 0o777) === 0o700, "only the app's user can read it");

  const csv = "type,name,id,category,units,invested,current,sip\nfund,Example Fund,INF000000001,Equity,10,1000,1250.5,500\nstock,EXAMPLE,EXAMPLE,,4,400,480,\n";
  const imported = await call("POST", "/api/portfolio/import", { csv });
  ok(imported.status === 200, `holdings save there (${imported.status} ${imported.body.error ?? ""})`);
  const portfolio = await call("GET", "/api/portfolio");
  ok((portfolio.body.funds as { current: number }[])?.[0]?.current === 1250.5, "and read back as numbers");
  await call("PUT", "/api/state", { hiddenModules: ["tax"] });
  const state = JSON.stringify((await call("GET", "/api/state")).body);
  ok(state.includes('["tax"]'), "JSON settings survive the round trip");
  ok((await call("GET", "/api/finance/history")).status === 200 && (await call("GET", "/api/budget")).status === 200, "history and budget read from it");
  const direct = postgres(url, { max: 1 });
  const [{ count }] = await direct`select count(*)::int as count from snapshots`;
  ok(count === 1, "the rows are in that Postgres");
  const kinds = await direct`select jsonb_typeof(value) as kind from app_state where key = 'hiddenModules'`.catch(() => []);
  ok(kinds[0]?.kind === "array", "JSON is stored as JSON, not as text");
  const [{ actions }] = await direct`select string_agg(action, ',') as actions from audit_log`;
  ok(String(actions).includes("database_connected"), "the change is in the activity log");
  ok((await call("POST", "/api/kite/keys", { apiKey: "examplekey1", apiSecret: "examplesecret1" })).status === 200, "a broker key saves there too");
  await direct`insert into broker_connections (user_id, id, broker, method, access_token_enc) values ('you@example.com', 'groww', 'groww', 'mcp-oauth', 'v2.gone.x.y')`;

  await start({ MIRADHANA_ENCRYPTION_KEY: secondKey, MIRADHANA_ENCRYPTION_KEY_PREVIOUS: firstKey, MIRADHANA_ALLOW_OPEN: "true" });
  const rotated = await call("GET", "/api/settings/encryption");
  const counts = rotated.body.counts as { outdated: number; unreadable: number };
  ok(counts?.outdated === 2 && counts?.unreadable === 1, `after a key change the old secrets are counted (${JSON.stringify(counts)})`);
  const again = await call("POST", "/api/settings/encryption");
  ok((again.body.counts as { outdated: number })?.outdated === 0, "Encrypt again leaves none on the old key");
  const [{ reopened }] = await direct`select api_secret_enc not like '%examplesecret%' as reopened from kite_connections`;
  ok(Boolean(reopened), "and broker keys are never stored readable");

  await start({ MIRADHANA_ENCRYPTION_KEY: secondKey, MIRADHANA_ALLOW_OPEN: "true" });
  ok((await call("GET", "/api/settings/database")).body.problem === null, "the new key alone opens the connection");
  await start({ MIRADHANA_ENCRYPTION_KEY: secondKey });
  ok((await fetch(`${origin}/api/me`)).status === 503, "without sign-in or the private-network switch, the connected database is locked");
  await start({ MIRADHANA_ENCRYPTION_KEY: firstKey, MIRADHANA_ALLOW_OPEN: "true" });
  const lost = await call("GET", "/api/settings/database");
  ok(lost.body.storage === "postgres" && String(lost.body.problem).includes("encryption key"), "with the wrong key it says so instead of showing another database");
  ok((await call("DELETE", "/api/settings/database")).body.storage === "memory", "Disconnect goes back to the built-in database");
  const [{ count: kept }] = await direct`select count(*)::int as count from snapshots`;
  ok(kept === 1, "and leaves the data where it was");
  await direct.end();
  ok(!seen.some((text) => text.includes(password)), "no answer ever contained the password");
}

/** Makes the database, runs the check, and always drops what it made. */
async function main() {
  const admin = postgres(adminUrl!, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`create role ${role} login createrole password '${password}'`);
    await admin.unsafe(`create database ${databaseName} owner ${role}`);
    await check();
  } finally {
    stop();
    await admin.unsafe(`drop database if exists ${databaseName} with (force)`);
    await admin.unsafe(`drop role if exists ${role}`).catch(() => undefined);
    await admin.end();
    rmSync(secretsFolder, { recursive: true, force: true });
  }
  console.log(`database settings: ${failures} problem(s)`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
