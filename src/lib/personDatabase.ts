import "server-only";
import { decrypt, encrypt, encryptionConfigured } from "@/lib/crypto";
import { ownerEmails, personalDatabases } from "@/lib/config";
import { testDatabase, type DatabaseLock, type DatabaseReport } from "@/lib/databaseSettings";
import { DatabaseProblem, UNREACHABLE, connectionProblem, summarizeDatabase, type DatabaseSettings, type DatabaseSummary } from "@/lib/databaseUrl";
import { db } from "@/lib/db";
import { openOwnDatabase, type OwnDatabase } from "@/lib/ownDatabase";
import { requestPerson } from "@/lib/requestPerson";
import { secretContext } from "@/lib/secretColumns";

/**
 * Each invited person's own database. Miradhana keeps only the encrypted
 * connection string (`person_databases`, in the install's database) and sends
 * every query about that person to the database it names. Without one, or when
 * nobody is known, a query is refused: it never falls back to the install's
 * database. Owners use the install's.
 */

const TABLE = "person_databases";
/** How long a connection string is remembered, so a page's many requests don't each look it up. Short, because another server may have changed it. */
const REMEMBER_MS = 5_000;
/** A person's connections close after this long without a query. */
const IDLE_MS = 5 * 60_000;
/** People with open connections at the same time on one server; the one idle longest makes room. */
const MAX_OPEN = 25;

/** Whether this person must bring their own database. */
export const bringsOwnDatabase = (email: string) => personalDatabases() && !ownerEmails.includes(email.toLowerCase());

const contextFor = (email: string) => secretContext(TABLE, "connection_enc", { user_id: email });

interface OpenDatabase {
  sealed: string;
  usedAt: number;
  database: Promise<OwnDatabase>;
}

// One set per server process, shared by every route bundle (Next.js may load this module more than once).
const GLOBAL_KEY = Symbol.for("miradhana.personDatabases");
interface Shared {
  remembered: Map<string, { sealed: string | null; at: number }>;
  open: Map<string, OpenDatabase>;
}
const holder = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Shared };
const shared = (holder[GLOBAL_KEY] ??= { remembered: new Map(), open: new Map() });

/** This person's connection as stored, or null when they haven't connected a database. */
async function sealedConnection(email: string): Promise<string | null> {
  const known = shared.remembered.get(email);
  if (known && Date.now() - known.at < REMEMBER_MS) return known.sealed;
  const { data, error } = await db().from(TABLE).select("connection_enc").eq("user_id", email).maybeSingle();
  if (error) throw new DatabaseProblem("Miradhana couldn't look up where your data is. Try again.");
  const sealed = (data?.connection_enc as string | undefined) ?? null;
  // "None yet" isn't remembered, so connecting on one server counts at once on the others.
  if (sealed) shared.remembered.set(email, { sealed, at: Date.now() });
  return sealed;
}

function unseal(email: string, sealed: string): DatabaseSettings {
  try {
    return JSON.parse(decrypt(sealed, contextFor(email))) as DatabaseSettings;
  } catch {
    throw new DatabaseProblem("Your saved connection can't be opened any more. Connect your database again.");
  }
}

/** True when this person still has to connect a database before anything of theirs can be read or saved. */
export const needsDatabase = async (email: string) => bringsOwnDatabase(email) && !(await sealedConnection(email));

function close(email: string) {
  const existing = shared.open.get(email);
  shared.open.delete(email);
  existing?.database.then((database: OwnDatabase) => database.close()).catch(() => undefined);
}

/** Forgets what this server remembers about a person's database and closes it. */
export function forgetPersonDatabase(email: string) {
  shared.remembered.delete(email);
  close(email);
}

/** This person's database, opened when it isn't yet. Makes room by closing idle ones. */
function opened(email: string, sealed: string): Promise<OwnDatabase> {
  const now = Date.now();
  const existing = shared.open.get(email);
  if (existing?.sealed === sealed) {
    existing.usedAt = now;
    return existing.database;
  }
  close(email);
  for (const [other, { usedAt }] of shared.open) if (now - usedAt > IDLE_MS) close(other);
  if (shared.open.size >= MAX_OPEN) close([...shared.open].sort((first, second) => first[1].usedAt - second[1].usedAt)[0][0]);
  const database = openOwnDatabase(unseal(email, sealed), "person", { connections: 2, queryTimeout: 10 });
  const entry = { sealed, usedAt: now, database };
  shared.open.set(email, entry);
  // A failed start isn't kept, so the next request tries again.
  database.catch(() => {
    if (shared.open.get(email) === entry) shared.open.delete(email);
  });
  return database;
}

const refuse = (message: string, code: string) => new Response(JSON.stringify({ message, code }), { status: 503, headers: { "content-type": "application/json" } });

/** Code on the answer to a query for someone who has no database yet. */
export const NO_DATABASE = "no_database";

/** Answers a query about someone's own data from their database, or null when it belongs in the install's: they are an owner. */
export async function personFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response | null> {
  const email = (await requestPerson())?.toLowerCase();
  if (!email) return refuse("Miradhana doesn't know whose data this is.", "no_person");
  if (!bringsOwnDatabase(email)) return null;
  try {
    const sealed = await sealedConnection(email);
    if (!sealed) return refuse("Connect your database in Settings first.", NO_DATABASE);
    return await (await opened(email, sealed)).answer(new Request(input, init));
  } catch (error) {
    return refuse(error instanceof DatabaseProblem ? error.message : connectionProblem(error), UNREACHABLE);
  }
}

/** Encrypts a person's connection, saves it and uses it from the next query on. */
export async function savePersonDatabase(email: string, settings: DatabaseSettings) {
  const { error } = await db()
    .from(TABLE)
    .upsert({ user_id: email, connection_enc: encrypt(JSON.stringify(settings), contextFor(email)), connected_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  forgetPersonDatabase(email);
}

/** Forgets a person's connection string. Their database isn't touched. */
export async function removePersonDatabase(email: string) {
  const { error } = await db().from(TABLE).delete().eq("user_id", email);
  if (error) throw new Error(error.message);
  forgetPersonDatabase(email);
}

/** Everyone who connected a database, for jobs that go through them all. */
export async function peopleWithDatabases(): Promise<string[]> {
  if (!personalDatabases()) return [];
  const { data, error } = await db().from(TABLE).select("user_id");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => String(row.user_id));
}

/** A person's Settings → Database in one answer. Never the password. */
export interface PersonDatabaseView {
  connection: DatabaseSummary | null;
  lock: Extract<DatabaseLock, "no-key"> | null;
  problem: string | null;
  report: DatabaseReport | null;
}

/** What Settings shows a person about their database, with a live check of it. */
export async function personDatabaseView(email: string): Promise<PersonDatabaseView> {
  const view: PersonDatabaseView = { connection: null, lock: encryptionConfigured() ? null : "no-key", problem: null, report: null };
  try {
    const sealed = await sealedConnection(email);
    if (!sealed) return view;
    const settings = unseal(email, sealed);
    view.connection = summarizeDatabase(settings);
    view.report = await testDatabase(settings, "person");
  } catch (error) {
    view.problem = error instanceof DatabaseProblem ? error.message : connectionProblem(error);
  }
  return view;
}
