/**
 * A local stand-in for Supabase, for testing the "your own database" code
 * path without a Supabase project: real Postgres (PGlite, in memory) behind
 * the PostgREST subset in src/lib/postgrest.ts, with every migration applied
 * and the demo data loaded for you@example.com.
 *
 *   npm run db:fake            (port 54321)
 *   tsx scripts/dev/fake-supabase.ts [port]
 *
 * Then run the app with SUPABASE_URL=http://localhost:<port>, any
 * SUPABASE_SERVICE_ROLE_KEY, and MIRADHANA_ALLOW_OPEN=true (or Google sign-in).
 * Not for production.
 */
import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { demoSeedSql } from "../../src/lib/demoSeed";
import { handleRest, readSchema, type SqlRunner } from "../../src/lib/postgrest";

/** Starts the database, applies the migrations and demo data, and serves PostgREST requests on the port. */
async function main() {
  const port = Number(process.argv[2] ?? 54321);
  const database = new PGlite({ parsers: { 1700: (text: string) => Number(text), 20: (text: string) => Number(text) } });
  for (const role of ["anon", "authenticated", "service_role"]) await database.exec(`do $$ begin create role ${role}; exception when duplicate_object then null; end $$;`);
  await database.exec("create table if not exists schema_migrations (filename text primary key, checksum text, applied_at timestamptz not null default now())");
  const folder = join(process.cwd(), "supabase/migrations");
  for (const name of readdirSync(folder).filter((fileName) => fileName.endsWith(".sql")).sort()) {
    await database.exec(readFileSync(join(folder, name), "utf8"));
    await database.query("insert into schema_migrations (filename) values ($1) on conflict do nothing", [name]);
  }
  for (const statement of demoSeedSql("you@example.com")) await database.exec(statement);
  const runner = database as unknown as SqlRunner;
  const schema = await readSchema(runner);

  http
    .createServer(async (incoming, outgoing) => {
      let body = "";
      for await (const chunk of incoming) body += chunk;
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === "string") headers.set(name, value);
      const request = new Request(`http://localhost:${port}${incoming.url}`, { method: incoming.method, headers, body: incoming.method === "GET" || incoming.method === "HEAD" ? undefined : body });
      const answer = await handleRest(runner, schema, request);
      outgoing.writeHead(answer.status, { "content-type": "application/json" });
      outgoing.end(await answer.text());
    })
    .listen(port, () => console.log(`fake supabase on http://localhost:${port}`));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
