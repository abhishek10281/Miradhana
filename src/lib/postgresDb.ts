import postgres, { type Sql } from "postgres";
import { DatabaseProblem, connectionProblem, type DatabaseSettings } from "@/lib/databaseUrl";
import { applyPending, migrationStatus } from "@/lib/migrationRunner";
import type { OwnDatabase } from "@/lib/ownDatabase";
import { handleRest, readSchema, type RestSchema, type SqlRunner } from "@/lib/postgrest";

const asNumber = { serialize: (value: unknown) => String(value), parse: (text: string) => Number(text) };

/** Errors about the query itself (classes 22, 23, 42 and P0) are answered as the query's result; anything else is about the connection, whose own words are kept back. */
const aboutTheQuery = (error: unknown) => /^(22|23|42|P0)[0-9A-Z]{3}$/.test(String((error as { code?: string }).code ?? ""));

/**
 * Opens your own Postgres. `addresses` are the host's, already checked: the
 * connection goes to those and nowhere else, while over TLS the certificate
 * must be valid for the name that was typed.
 */
export function openPostgres(settings: DatabaseSettings, addresses: string[], options: { connections: number; queryTimeout: number }): OwnDatabase {
  const sql = postgres({
    host: addresses,
    port: addresses.map(() => settings.port),
    database: settings.database,
    user: settings.user,
    password: settings.password,
    ssl: settings.encrypted ? { rejectUnauthorized: true, host: settings.host, servername: /^[\d.]+$|:/.test(settings.host) ? undefined : settings.host, ca: settings.certificate } : false,
    // Named statements don't work through a transaction pooler such as Supabase's.
    prepare: false,
    max: options.connections,
    connect_timeout: 8,
    idle_timeout: 30,
    query_timeout: options.queryTimeout,
    connection: { application_name: "miradhana" },
    onnotice: () => {},
    types: {
      // As PostgREST answers them: plain numbers. JSON arrives here already written as text.
      numeric: { to: 1700, from: [1700], ...asNumber },
      bigint: { to: 20, from: [20], ...asNumber },
      json: { to: 114, from: [114, 3802], serialize: (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value)), parse: (text: string) => JSON.parse(text) },
    },
  }) as unknown as Sql;
  const runner: SqlRunner = {
    query: async (text, params = []) => {
      try {
        return { rows: [...(await sql.unsafe(text, params as never[]))] as Record<string, unknown>[] };
      } catch (error) {
        if (aboutTheQuery(error)) throw error;
        throw new DatabaseProblem(connectionProblem(error));
      }
    },
  };
  let schema: RestSchema | undefined;
  return {
    answer: async (request) => {
      schema ??= await readSchema(runner);
      return handleRest(runner, schema, request);
    },
    version: async () => `Postgres ${String((await sql`select current_setting('server_version') as version`)[0].version).split(" ")[0]}`,
    status: async (files) => migrationStatus(sql, files),
    createTables: async (files) => void (await applyPending(sql, files)),
    close: () => sql.end({ timeout: 10 }),
  };
}
