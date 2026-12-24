import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/apiAuth";
import { recordAudit } from "@/lib/auditDb";
import { createTables, databaseLock, databaseView, saveDatabase, stopUsingDatabase, testDatabase } from "@/lib/databaseSettings";
import { DatabaseProblem } from "@/lib/databaseUrl";
import { currentDatabase } from "@/lib/ownDatabase";
import { ownerChange, readConnection } from "@/lib/settingsRequest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/settings/database (owners only): which database is in use, whether it answers, and whether it can be changed here. Never the password. */
export async function GET() {
  const user = await requireOwner();
  if (user.error) return user.error;
  return NextResponse.json(await databaseView());
}

/**
 * PUT /api/settings/database (owners only): connects a SQL database. Body
 * `{ url, certificate?, createTables? }`. Signs in first; only a connection
 * that works, with Miradhana's tables up to date, is encrypted and saved.
 * Without `createTables`, missing tables answer 409 with `needsTables`.
 */
export async function PUT(request: NextRequest) {
  const asked = await readConnection(request);
  if (asked.refused) return asked.refused;
  const { settings, email } = asked;
  try {
    const report = await testDatabase(settings);
    if (report.strangers.length) return NextResponse.json({ error: "That database already has tables with Miradhana's names that Miradhana didn't make. Use an empty database.", report }, { status: 409 });
    if (report.pending.length) {
      if (!asked.createTables) return NextResponse.json({ error: "Miradhana's tables aren't all there yet.", needsTables: true, report }, { status: 409 });
      await createTables(settings);
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof DatabaseProblem ? error.message : "Couldn't connect to the database." }, { status: 422 });
  }
  try {
    saveDatabase(settings);
  } catch {
    return NextResponse.json({ error: "The connection works, but the server couldn't save it. Check that it can write to MIRADHANA_SECRETS_DIR." }, { status: 500 });
  }
  await recordAudit(email, "database_connected", { target: settings.host || settings.database });
  return NextResponse.json(await databaseView());
}

/** DELETE /api/settings/database (owners only): forgets the saved connection and returns to the built-in database. The database keeps its data. */
export async function DELETE(request: NextRequest) {
  const owner = await ownerChange(request);
  if (owner.refused) return owner.refused;
  if (databaseLock() === "environment") return NextResponse.json({ error: "This install's database is set on the server, so it can't be changed here." }, { status: 409 });
  try {
    const settings = currentDatabase()?.settings;
    const host = settings?.host || settings?.database;
    if (host) await recordAudit(owner.email, "database_disconnected", { target: host });
  } catch {
    // A connection that can't be opened any more can still be forgotten.
  }
  stopUsingDatabase();
  return NextResponse.json(await databaseView());
}
