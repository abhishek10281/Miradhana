import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/apiAuth";
import { databaseLock, type DatabaseLock } from "@/lib/databaseSettings";
import { parseDatabaseUrl, type DatabaseSettings } from "@/lib/databaseUrl";
import { createRateLimiter } from "@/lib/errorReports";
import { fromOwnPage } from "@/lib/sameOrigin";

const LOCKED: Record<DatabaseLock, string> = {
  environment: "This install's database is set on the server, so it can't be changed here.",
  open: "Changing the database needs Google sign-in, or MIRADHANA_ALLOW_OPEN=true on a private network.",
  "no-key": "Saving a connection needs an encryption key on the server first.",
  "no-disk": "This server doesn't keep files, so it can't save a connection. Set MIRADHANA_DATABASE_URL on it instead.",
};

/** Each try makes the server sign in somewhere, so an owner gets ten in ten minutes. */
const allowTry = createRateLimiter(10, 10 * 60_000);

const refuse = (error: string, status: number) => ({ refused: NextResponse.json({ error }, { status }) });

/** Lets an owner's change through when it comes from Miradhana's own pages; otherwise the answer to send. */
export async function ownerChange(request: NextRequest): Promise<{ email: string; refused?: undefined } | { refused: NextResponse; email?: undefined }> {
  const user = await requireOwner();
  if (user.error) return { refused: user.error };
  if (!fromOwnPage(request.headers)) return refuse("This can only be changed from Miradhana's own pages.", 403);
  return { email: user.email };
}

/** Reads the connection an owner sent, for a test or a save, after every check that doesn't need the network. */
export async function readConnection(request: NextRequest): Promise<{ email: string; settings: DatabaseSettings; createTables: boolean; refused?: undefined } | { refused: NextResponse }> {
  const owner = await ownerChange(request);
  if (owner.refused) return owner;
  const lock = databaseLock();
  if (lock) return refuse(LOCKED[lock], 409);
  if (!allowTry(owner.email, Date.now())) return refuse("Too many tries. Wait ten minutes and try again.", 429);
  const body = (await request.json().catch(() => null)) as { url?: unknown; certificate?: unknown; createTables?: unknown } | null;
  const parsed = parseDatabaseUrl(typeof body?.url === "string" ? body.url : "", typeof body?.certificate === "string" ? body.certificate : undefined);
  if ("problem" in parsed) return refuse(parsed.problem, 400);
  return { email: owner.email, settings: parsed.settings, createTables: body?.createTables === true };
}
