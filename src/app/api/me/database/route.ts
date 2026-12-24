import { NextResponse, type NextRequest } from "next/server";
import { recordAudit } from "@/lib/auditDb";
import { connectDatabase } from "@/lib/databaseSettings";
import { personDatabaseView, removePersonDatabase, savePersonDatabase } from "@/lib/personDatabase";
import { databasePerson, personChange, readPersonConnection } from "@/lib/settingsRequest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/me/database (invited people): where this person's data is kept and whether it answers. Never the password. */
export async function GET() {
  const person = await databasePerson();
  if (person.refused) return person.refused;
  return NextResponse.json(await personDatabaseView(person.email));
}

/**
 * PUT /api/me/database (invited people): connects this person's own database.
 * Body `{ url, certificate?, createTables? }`, Postgres, MySQL or MariaDB.
 * Only a connection that works, with Miradhana's tables up to date, is
 * encrypted and saved. Without `createTables`, missing tables answer 409 with
 * `needsTables`.
 */
export async function PUT(request: NextRequest) {
  const asked = await readPersonConnection(request);
  if (asked.refused) return asked.refused;
  const refused = await connectDatabase(asked.settings, asked.createTables, "person");
  if (refused) return NextResponse.json(refused.body, { status: refused.status });
  try {
    await savePersonDatabase(asked.email, asked.settings);
  } catch {
    return NextResponse.json({ error: "The connection works, but Miradhana couldn't save it. Try again." }, { status: 502 });
  }
  await recordAudit(asked.email, "database_connected", { target: asked.settings.host });
  return NextResponse.json(await personDatabaseView(asked.email));
}

/** DELETE /api/me/database (invited people): forgets this person's connection string. Their database keeps its data. */
export async function DELETE(request: NextRequest) {
  const person = await personChange(request);
  if (person.refused) return person.refused;
  try {
    await removePersonDatabase(person.email);
  } catch {
    return NextResponse.json({ error: "Couldn't disconnect. Try again." }, { status: 502 });
  }
  await recordAudit(person.email, "database_disconnected");
  return NextResponse.json(await personDatabaseView(person.email));
}
